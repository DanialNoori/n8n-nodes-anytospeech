import type {
	IDataObject,
	IExecuteFunctions,
	INodeExecutionData,
	INodeProperties,
	INodeType,
	INodeTypeDescription,
} from 'n8n-workflow';
import { NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';

import { callTool, downloadArtifacts, uploadBinary, waitForCompletion } from './GenericFunctions';

const show = (resource: string, operation: string[]) => ({ show: { resource: [resource], operation } });

/** Audio-producing operations get the same "download the file" switch. */
const AUDIO_OPS: Record<string, string[]> = {
	speech: ['generate', 'multiSpeaker', 'fromDocument', 'fromSubtitles'],
	podcast: ['generate'],
	music: ['generate'],
	soundEffect: ['generate'],
};

function downloadFields(): INodeProperties[] {
	const fields: INodeProperties[] = [];
	for (const [resource, operation] of Object.entries(AUDIO_OPS)) {
		fields.push(
			{
				displayName: 'Download Audio',
				name: 'download',
				type: 'boolean',
				default: true,
				description: 'Whether to download the generated audio into the output as binary data, not only its URL',
				displayOptions: show(resource, operation),
			},
			{
				displayName: 'Put Output File in Field',
				name: 'binaryPropertyName',
				type: 'string',
				default: 'data',
				description: 'Binary field for the audio. Extra files (second takes, other formats) go to data_1, data_2 and so on.',
				displayOptions: { show: { resource: [resource], operation, download: [true] } },
			},
		);
	}
	return fields;
}

const voiceField = (resource: string, operation: string[], name = 'voice', displayName = 'Voice'): INodeProperties => ({
	displayName,
	name,
	type: 'string',
	default: '',
	placeholder: 'e.g. Puck, en-US-Studio-O, donald-trump, clone:123',
	description: 'Voice ID, display name, character slug, or clone: followed by your cloned voice number. Leave empty for the default voice. Use Voice → Search to find IDs.',
	displayOptions: show(resource, operation),
});

const inputSourceFields = (resource: string, operation: string[], fileHint: string): INodeProperties[] => [
	{
		displayName: 'Input',
		name: 'inputSource',
		type: 'options',
		options: [
			{ name: 'Binary File', value: 'binary' },
			{ name: 'URL', value: 'url' },
		],
		default: 'binary',
		displayOptions: show(resource, operation),
	},
	{
		displayName: 'Input Binary Field',
		name: 'inputBinaryProperty',
		type: 'string',
		default: 'data',
		description: `Binary field holding the ${fileHint}`,
		displayOptions: { show: { resource: [resource], operation, inputSource: ['binary'] } },
	},
	{
		displayName: 'File URL',
		name: 'fileUrl',
		type: 'string',
		default: '',
		required: true,
		description: `Public URL of the ${fileHint}`,
		displayOptions: { show: { resource: [resource], operation, inputSource: ['url'] } },
	},
];

export class AnyToSpeech implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'AnyToSpeech',
		name: 'anyToSpeech',
		icon: { light: 'file:anytospeech.light.svg', dark: 'file:anytospeech.dark.svg' },
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description: 'Text to speech in 1,000+ voices, podcasts, transcription, translation, music and sound effects',
		defaults: { name: 'AnyToSpeech' },
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		usableAsTool: true,
		credentials: [{ name: 'anyToSpeechApi', required: true }],
		properties: [
			{
				displayName: 'Resource',
				name: 'resource',
				type: 'options',
				noDataExpression: true,
				options: [
					{ name: 'Account', value: 'account' },
					{ name: 'Job', value: 'job' },
					{ name: 'Music', value: 'music' },
					{ name: 'Podcast', value: 'podcast' },
					{ name: 'Sound Effect', value: 'soundEffect' },
					{ name: 'Speech', value: 'speech' },
					{ name: 'Transcription', value: 'transcription' },
					{ name: 'Translation', value: 'translation' },
					{ name: 'Voice', value: 'voice' },
				],
				default: 'speech',
			},

			// ---------- operations ----------
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['speech'] } },
				options: [
					{ name: 'Generate', value: 'generate', action: 'Generate speech from text', description: 'Turn text into speech' },
					{ name: 'Multi-Speaker', value: 'multiSpeaker', action: 'Generate a multi speaker dialogue', description: 'Dialogue with a different voice per speaker' },
					{ name: 'From Document', value: 'fromDocument', action: 'Generate speech from a document', description: 'PDF, DOCX, PPTX or TXT to audio' },
					{ name: 'From Subtitles', value: 'fromSubtitles', action: 'Generate speech from subtitles', description: 'SRT or VTT to timed audio' },
				],
				default: 'generate',
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['podcast'] } },
				options: [{ name: 'Generate', value: 'generate', action: 'Generate a podcast', description: 'Two-host podcast from a topic or a script' }],
				default: 'generate',
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['transcription'] } },
				options: [
					{ name: 'Create', value: 'create', action: 'Transcribe audio or video', description: 'Speech to text' },
					{ name: 'Get', value: 'get', action: 'Get a transcription', description: 'Fetch status and text' },
				],
				default: 'create',
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['translation'] } },
				options: [{ name: 'Translate Text', value: 'text', action: 'Translate text' }],
				default: 'text',
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['music'] } },
				options: [{ name: 'Generate', value: 'generate', action: 'Generate a song', description: 'Song or instrumental from a prompt or lyrics' }],
				default: 'generate',
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['soundEffect'] } },
				options: [{ name: 'Generate', value: 'generate', action: 'Generate a sound effect' }],
				default: 'generate',
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['voice'] } },
				options: [{ name: 'Search', value: 'search', action: 'Search voices' }],
				default: 'search',
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['job'] } },
				options: [{ name: 'Get', value: 'get', action: 'Get a job', description: 'Status and files of an earlier job' }],
				default: 'get',
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['account'] } },
				options: [{ name: 'Get Usage', value: 'getUsage', action: 'Get account usage', description: 'Plan, credits and limits' }],
				default: 'getUsage',
			},

			// ---------- speech: generate ----------
			{
				displayName: 'Text',
				name: 'text',
				type: 'string',
				typeOptions: { rows: 4 },
				default: '',
				required: true,
				description:
					'Text to speak. Square-bracket cues are performed, not read: [excited], [whispering], [laugh], [pause].',
				displayOptions: show('speech', ['generate']),
			},
			voiceField('speech', ['generate', 'fromDocument', 'fromSubtitles']),
			{
				displayName: 'Options',
				name: 'speechOptions',
				type: 'collection',
				placeholder: 'Add Option',
				default: {},
				displayOptions: show('speech', ['generate', 'fromDocument', 'fromSubtitles']),
				options: [
					{ displayName: 'Delivery Direction', name: 'vibe', type: 'string', default: '', placeholder: 'calm documentary narrator, slow pace', description: 'Whole-clip direction in English (cloned and Inworld voices)' },
					{ displayName: 'Language', name: 'language', type: 'string', default: '', placeholder: 'pt-BR', description: 'BCP-47 code of the text language' },
					{ displayName: 'Speed', name: 'speed', type: 'number', typeOptions: { minValue: 0.5, maxValue: 2, numberPrecision: 2 }, default: 1 },
				],
			},

			// ---------- speech: multi-speaker ----------
			{
				displayName: 'Speakers',
				name: 'speakers',
				type: 'fixedCollection',
				typeOptions: { multipleValues: true },
				default: {},
				placeholder: 'Add Speaker',
				description: 'Speakers in order. Lines refer to them by number, starting at 0.',
				displayOptions: show('speech', ['multiSpeaker']),
				options: [
					{
						name: 'speaker',
						displayName: 'Speaker',
						values: [
							{ displayName: 'Name', name: 'name', type: 'string', default: '' },
							{ displayName: 'Voice', name: 'voice', type: 'string', default: '', required: true },
						],
					},
				],
			},
			{
				displayName: 'Lines',
				name: 'lines',
				type: 'fixedCollection',
				typeOptions: { multipleValues: true, sortable: true },
				default: {},
				placeholder: 'Add Line',
				displayOptions: show('speech', ['multiSpeaker']),
				options: [
					{
						name: 'line',
						displayName: 'Line',
						values: [
							{ displayName: 'Speaker Number', name: 'speaker', type: 'number', default: 0 },
							{ displayName: 'Text', name: 'text', type: 'string', default: '', typeOptions: { rows: 2 } },
							{ displayName: 'Pause Before (Seconds)', name: 'pause_seconds', type: 'number', default: 0 },
						],
					},
				],
			},
			{
				displayName: 'Lines (JSON)',
				name: 'linesJson',
				type: 'json',
				default: '',
				description:
					'Optional. An array like [{"speaker":0,"text":"Hi"},{"speaker":1,"text":"Hello"}]. Use this instead of Lines when the dialogue comes from an earlier node.',
				displayOptions: show('speech', ['multiSpeaker']),
			},

			// ---------- speech: from document / subtitles ----------
			...inputSourceFields('speech', ['fromDocument'], 'PDF, DOCX, PPTX or TXT file'),
			{
				displayName: 'Subtitles',
				name: 'subtitles',
				type: 'string',
				typeOptions: { rows: 6 },
				default: '',
				required: true,
				description: 'SRT or VTT text',
				displayOptions: show('speech', ['fromSubtitles']),
			},

			// ---------- podcast ----------
			{
				displayName: 'Source',
				name: 'podcastMode',
				type: 'options',
				options: [
					{ name: 'Topic (AI Writes the Script)', value: 'topic' },
					{ name: 'My Script', value: 'paste' },
				],
				default: 'topic',
				displayOptions: show('podcast', ['generate']),
			},
			{
				displayName: 'Topic',
				name: 'topic',
				type: 'string',
				typeOptions: { rows: 3 },
				default: '',
				required: true,
				displayOptions: { show: { resource: ['podcast'], operation: ['generate'], podcastMode: ['topic'] } },
			},
			{
				displayName: 'Script',
				name: 'script',
				type: 'string',
				typeOptions: { rows: 8 },
				default: '',
				required: true,
				description: 'Lines like "Speaker 1: ..." and "Speaker 2: ...". Cues like [laugh] are performed.',
				displayOptions: { show: { resource: ['podcast'], operation: ['generate'], podcastMode: ['paste'] } },
			},
			{
				displayName: 'Options',
				name: 'podcastOptions',
				type: 'collection',
				placeholder: 'Add Option',
				default: {},
				displayOptions: show('podcast', ['generate']),
				options: [
					{ displayName: 'Host 1 Voice', name: 'voice1', type: 'string', default: '' },
					{ displayName: 'Host 2 Voice', name: 'voice2', type: 'string', default: '' },
					{ displayName: 'Intro', name: 'intro', type: 'string', default: '' },
					{ displayName: 'Length (Minutes)', name: 'duration_minutes', type: 'number', default: 5 },
					{ displayName: 'Title', name: 'title', type: 'string', default: '' },
				],
			},

			// ---------- transcription ----------
			...inputSourceFields('transcription', ['create'], 'audio or video file'),
			{
				displayName: 'Wait for Result',
				name: 'wait',
				type: 'boolean',
				default: true,
				description: 'Whether to wait until the transcript is ready. Off returns the transcription ID at once.',
				displayOptions: show('transcription', ['create']),
			},
			{
				displayName: 'Transcription ID',
				name: 'transcriptionId',
				type: 'number',
				default: 0,
				required: true,
				displayOptions: show('transcription', ['get']),
			},

			// ---------- translation ----------
			{
				displayName: 'Text',
				name: 'translateText',
				type: 'string',
				typeOptions: { rows: 4 },
				default: '',
				required: true,
				displayOptions: show('translation', ['text']),
			},
			{
				displayName: 'Target Language',
				name: 'targetLanguage',
				type: 'string',
				default: 'en',
				placeholder: 'es, de, ja, pt-BR',
				displayOptions: show('translation', ['text']),
			},

			// ---------- music ----------
			{
				displayName: 'Prompt',
				name: 'musicPrompt',
				type: 'string',
				typeOptions: { rows: 3 },
				default: '',
				description: 'What the song is about and how it should feel. Give a prompt, lyrics, or both.',
				displayOptions: show('music', ['generate']),
			},
			{
				displayName: 'Options',
				name: 'musicOptions',
				type: 'collection',
				placeholder: 'Add Option',
				default: {},
				displayOptions: show('music', ['generate']),
				options: [
					{ displayName: 'Genre', name: 'genre', type: 'string', default: '' },
					{ displayName: 'Instrumental', name: 'instrumental', type: 'boolean', default: false },
					{ displayName: 'Language', name: 'language', type: 'string', default: '', placeholder: 'en' },
					{
						displayName: 'Length',
						name: 'length',
						type: 'options',
						options: [
							{ name: 'Clip (~30 S)', value: 'clip' },
							{ name: 'Short (~2 Min)', value: 'short' },
							{ name: 'Long (~3 Min)', value: 'long' },
						],
						default: 'short',
					},
					{ displayName: 'Lyrics', name: 'lyrics', type: 'string', typeOptions: { rows: 6 }, default: '', description: 'Sung word for word (20+ characters)' },
					{ displayName: 'Title', name: 'title', type: 'string', default: '' },
					{
						displayName: 'Vocal',
						name: 'vocal',
						type: 'options',
						options: [
							{ name: 'Auto', value: 'auto' },
							{ name: 'Female', value: 'female' },
							{ name: 'Male', value: 'male' },
						],
						default: 'auto',
					},
				],
			},

			// ---------- sound effect ----------
			{
				displayName: 'Description',
				name: 'sfxDescription',
				type: 'string',
				default: '',
				required: true,
				placeholder: 'soft wooden button click',
				description: 'What the sound is, in English (3-200 characters)',
				displayOptions: show('soundEffect', ['generate']),
			},
			{
				displayName: 'Length',
				name: 'sfxLength',
				type: 'options',
				options: [
					{ name: 'Interface (Up to 1.5 S)', value: 'ui' },
					{ name: 'Short (3 S)', value: 'short' },
					{ name: 'Medium (6 S)', value: 'medium' },
					{ name: 'Long (12 S)', value: 'long' },
				],
				default: 'ui',
				displayOptions: show('soundEffect', ['generate']),
			},
			{
				displayName: 'File Format to Download',
				name: 'sfxFormat',
				type: 'options',
				options: [
					{ name: 'MP3', value: 'mp3' },
					{ name: 'WAV', value: 'wav' },
					{ name: 'OGG', value: 'ogg' },
					{ name: 'All', value: 'all' },
				],
				default: 'mp3',
				displayOptions: { show: { resource: ['soundEffect'], operation: ['generate'], download: [true] } },
			},

			// ---------- voice search ----------
			{
				displayName: 'Filters',
				name: 'voiceFilters',
				type: 'collection',
				placeholder: 'Add Filter',
				default: {},
				displayOptions: show('voice', ['search']),
				options: [
					{
						displayName: 'Category',
						name: 'category',
						type: 'options',
						options: [
							{ name: 'Characters', value: 'characters' },
							{ name: 'My Voices (Clones)', value: 'mine' },
							{ name: 'Premium', value: 'premium' },
							{ name: 'Standard', value: 'standard' },
						],
						default: 'standard',
					},
					{
						displayName: 'Gender',
						name: 'gender',
						type: 'options',
						options: [
							{ name: 'Female', value: 'female' },
							{ name: 'Male', value: 'male' },
							{ name: 'Neutral', value: 'neutral' },
						],
						default: 'female',
					},
					{ displayName: 'Language', name: 'language', type: 'string', default: '', placeholder: 'en, es, pt-BR' },
					{ displayName: 'Limit', name: 'limit', type: 'number',
																																												description: 'Max number of results to return', typeOptions: { minValue: 1, maxValue: 200 }, default: 50 },
					{ displayName: 'Search Text', name: 'query', type: 'string', default: '', placeholder: 'british, narrator, santa' },
				],
			},
			{
				displayName: 'Split Into Items',
				name: 'splitVoices',
				type: 'boolean',
				default: true,
				description: 'Whether to output one item per voice instead of one item with a list',
				displayOptions: show('voice', ['search']),
			},

			// ---------- job ----------
			{
				displayName: 'Job ID',
				name: 'jobId',
				type: 'string',
				default: '',
				required: true,
				displayOptions: show('job', ['get']),
			},

			...downloadFields(),
		],
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const out: INodeExecutionData[] = [];
		const executionId = this.getExecutionId?.() || String(Date.now());
		const nodeName = this.getNode().name;

		for (let i = 0; i < items.length; i++) {
			try {
				const resource = this.getNodeParameter('resource', i) as string;
				const operation = this.getNodeParameter('operation', i) as string;
				// The same execution + node + item never gets charged twice when n8n retries.
				const idempotency_key = `n8n-${executionId}-${nodeName}-${i}`.slice(0, 200);
				let result: IDataObject;

				if (resource === 'speech' && operation === 'generate') {
					const options = this.getNodeParameter('speechOptions', i, {}) as IDataObject;
					result = await callTool.call(this, 'speech_synthesize', clean({
						text: this.getNodeParameter('text', i) as string,
						voice: this.getNodeParameter('voice', i, '') as string,
						...options,
						idempotency_key,
					}), i);
				} else if (resource === 'speech' && operation === 'multiSpeaker') {
					const speakers = ((this.getNodeParameter('speakers', i, {}) as IDataObject).speaker as IDataObject[]) || [];
					let lines = ((this.getNodeParameter('lines', i, {}) as IDataObject).line as IDataObject[]) || [];
					const linesJson = this.getNodeParameter('linesJson', i, '') as string | IDataObject[];
					if (linesJson && (typeof linesJson !== 'string' || linesJson.trim())) {
						lines = (typeof linesJson === 'string' ? JSON.parse(linesJson) : linesJson) as IDataObject[];
					}
					if (!speakers.length || !lines.length) {
						throw new NodeOperationError(this.getNode(), 'Add at least one speaker and one line', { itemIndex: i });
					}
					result = await callTool.call(this, 'speech_multi_speaker', {
						speakers: speakers.map((s) => clean({ name: s.name, voice: s.voice })),
						lines: lines.map((l) => clean({ speaker: Number(l.speaker), text: String(l.text ?? ''), pause_seconds: Number(l.pause_seconds) || undefined })),
						idempotency_key,
					}, i);
				} else if (resource === 'speech' && operation === 'fromDocument') {
					const options = this.getNodeParameter('speechOptions', i, {}) as IDataObject;
					const source = await fileSource.call(this, i);
					result = await callTool.call(this, 'speech_from_document', clean({
						...source,
						voice: this.getNodeParameter('voice', i, '') as string,
						language: options.language,
						vibe: options.vibe,
						idempotency_key,
					}), i);
				} else if (resource === 'speech' && operation === 'fromSubtitles') {
					const options = this.getNodeParameter('speechOptions', i, {}) as IDataObject;
					result = await callTool.call(this, 'speech_from_srt', clean({
						subtitles: this.getNodeParameter('subtitles', i) as string,
						voice: this.getNodeParameter('voice', i, '') as string,
						language: options.language,
						vibe: options.vibe,
						idempotency_key,
					}), i);
				} else if (resource === 'podcast') {
					const mode = this.getNodeParameter('podcastMode', i) as string;
					const options = this.getNodeParameter('podcastOptions', i, {}) as IDataObject;
					result = await callTool.call(this, 'podcast_generate', clean({
						mode,
						topic: mode === 'topic' ? (this.getNodeParameter('topic', i) as string) : undefined,
						script: mode === 'paste' ? (this.getNodeParameter('script', i) as string) : undefined,
						...options,
						idempotency_key,
					}), i);
				} else if (resource === 'transcription' && operation === 'create') {
					const source = await fileSource.call(this, i);
					result = await callTool.call(this, 'transcription_create', { ...source, idempotency_key }, i);
					if (this.getNodeParameter('wait', i, true)) {
						result = await waitForCompletion.call(this, result, i, 60);
					}
				} else if (resource === 'transcription' && operation === 'get') {
					result = await callTool.call(this, 'transcription_get', {
						transcription_id: this.getNodeParameter('transcriptionId', i) as number,
					}, i);
				} else if (resource === 'translation') {
					result = await callTool.call(this, 'translation_text', {
						text: this.getNodeParameter('translateText', i) as string,
						target_language: this.getNodeParameter('targetLanguage', i) as string,
					}, i);
				} else if (resource === 'music') {
					const options = this.getNodeParameter('musicOptions', i, {}) as IDataObject;
					const prompt = this.getNodeParameter('musicPrompt', i, '') as string;
					if (!prompt && !options.lyrics) {
						throw new NodeOperationError(this.getNode(), 'Give a prompt, lyrics, or both', { itemIndex: i });
					}
					result = await callTool.call(this, 'music_generate', clean({ prompt, ...options, idempotency_key }), i);
				} else if (resource === 'soundEffect') {
					result = await callTool.call(this, 'sound_effect_generate', {
						description: this.getNodeParameter('sfxDescription', i) as string,
						length: this.getNodeParameter('sfxLength', i) as string,
						idempotency_key,
					}, i);
				} else if (resource === 'voice') {
					const filters = this.getNodeParameter('voiceFilters', i, {}) as IDataObject;
					result = await callTool.call(this, 'voices_list', clean(filters), i);
					if (this.getNodeParameter('splitVoices', i, true)) {
						const voices = (result.voices as IDataObject[]) || [];
						for (const voice of voices) out.push({ json: voice, pairedItem: { item: i } });
						continue;
					}
				} else if (resource === 'job') {
					result = await callTool.call(this, 'jobs_get', { job_id: this.getNodeParameter('jobId', i) as string }, i);
				} else if (resource === 'account') {
					result = await callTool.call(this, 'account_get_usage', {}, i);
				} else {
					throw new NodeOperationError(this.getNode(), `Unsupported operation ${resource}.${operation}`, { itemIndex: i });
				}

				// Long jobs may come back unfinished; wait for their files.
				if (AUDIO_OPS[resource]?.includes(operation)) {
					result = await waitForCompletion.call(this, result, i, 30);
				}

				const item: INodeExecutionData = { json: result, pairedItem: { item: i } };
				if (AUDIO_OPS[resource]?.includes(operation) && this.getNodeParameter('download', i, true)) {
					const prefix = this.getNodeParameter('binaryPropertyName', i, 'data') as string;
					const format = resource === 'soundEffect' ? (this.getNodeParameter('sfxFormat', i, 'mp3') as string) : 'mp3';
					const binary = await downloadArtifacts.call(this, result, prefix, format);
					if (Object.keys(binary).length) item.binary = binary;
				}
				out.push(item);
			} catch (error) {
				if (this.continueOnFail()) {
					out.push({ json: { error: (error as Error).message }, pairedItem: { item: i } });
					continue;
				}
				throw new NodeOperationError(this.getNode(), error as Error, { itemIndex: i });
			}
		}
		return [out];
	}
}

/** Drop empty values so the server applies its own defaults. */
function clean(obj: IDataObject): IDataObject {
	const result: IDataObject = {};
	for (const [key, value] of Object.entries(obj)) {
		if (value === undefined || value === null || value === '') continue;
		result[key] = value;
	}
	return result;
}

async function fileSource(this: IExecuteFunctions, i: number): Promise<IDataObject> {
	const source = this.getNodeParameter('inputSource', i) as string;
	if (source === 'url') return { url: this.getNodeParameter('fileUrl', i) as string };
	const property = this.getNodeParameter('inputBinaryProperty', i, 'data') as string;
	return { upload_id: await uploadBinary.call(this, i, property) };
}
