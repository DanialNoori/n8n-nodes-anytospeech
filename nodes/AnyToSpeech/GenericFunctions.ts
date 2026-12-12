import type { IBinaryData, IDataObject, IExecuteFunctions, ILoadOptionsFunctions, JsonObject } from 'n8n-workflow';
import { NodeApiError, NodeOperationError, sleep } from 'n8n-workflow';

type Ctx = IExecuteFunctions | ILoadOptionsFunctions;

const CREDENTIAL = 'anyToSpeechApi';
async function baseUrl(ctx: Ctx): Promise<string> {
	const creds = await ctx.getCredentials(CREDENTIAL);
	return String(creds.baseUrl || 'https://anytospeech.com').replace(/\/+$/, '');
}

/** Call one AnyToSpeech tool through the REST API (POST /api/v1/tools/<tool>). */
export async function callTool(this: Ctx, tool: string, args: IDataObject, itemIndex = 0): Promise<IDataObject> {
	let response: { statusCode: number; body: unknown };
	try {
		response = (await this.helpers.httpRequestWithAuthentication.call(this, CREDENTIAL, {
			method: 'POST',
			url: `${await baseUrl(this)}/api/v1/tools/${encodeURIComponent(tool)}`,
			body: args,
			json: true,
			returnFullResponse: true,
			ignoreHttpStatusErrors: true,
			timeout: 15 * 60 * 1000,
		})) as { statusCode: number; body: unknown };
	} catch (error) {
		throw new NodeApiError(this.getNode(), error as JsonObject, { itemIndex });
	}

	const payload = (response.body && typeof response.body === 'object' ? response.body : {}) as IDataObject;
	if (response.statusCode >= 400) {
		const code = payload.error ? ` (${payload.error})` : '';
		const description = payload.upgradeUrl ? `Upgrade: ${payload.upgradeUrl}` : undefined;
		throw new NodeApiError(
			this.getNode(),
			payload as JsonObject,
			{
				itemIndex,
				httpCode: String(response.statusCode),
				message: `AnyToSpeech${code}: ${payload.message || `HTTP ${response.statusCode}`}`,
				description,
			},
		);
	}
	return payload;
}

/** Upload a binary property from the input item; returns an upload_id for document/audio tools. */
export async function uploadBinary(this: IExecuteFunctions, itemIndex: number, propertyName: string): Promise<string> {
	const binary: IBinaryData = this.helpers.assertBinaryData(itemIndex, propertyName);
	const buffer = await this.helpers.getBinaryDataBuffer(itemIndex, propertyName);
	const form = new FormData();
	const blob = new Blob([buffer], { type: binary.mimeType || 'application/octet-stream' });
	form.append('file', blob, binary.fileName || 'upload');

	let response: IDataObject;
	try {
		response = (await this.helpers.httpRequestWithAuthentication.call(this, CREDENTIAL, {
			method: 'POST',
			url: `${await baseUrl(this)}/api/mcp/uploads`,
			body: form,
			json: true,
		})) as IDataObject;
	} catch (error) {
		throw new NodeApiError(this.getNode(), error as never, { itemIndex });
	}
	if (!response || !response.upload_id) {
		throw new NodeOperationError(this.getNode(), 'AnyToSpeech upload failed', { itemIndex });
	}
	return String(response.upload_id);
}

const PENDING = new Set(['queued', 'pending', 'processing', 'running']);

/** Poll a job (or transcription) until it finishes, or until maxMinutes passes. */
export async function waitForCompletion(
	this: IExecuteFunctions,
	payload: IDataObject,
	itemIndex: number,
	maxMinutes: number,
): Promise<IDataObject> {
	let current = payload;
	const deadline = Date.now() + maxMinutes * 60 * 1000;
	let delay = 3000;
	while (PENDING.has(String(current.status)) && Date.now() < deadline) {
		await sleep(delay);
		delay = Math.min(delay * 1.5, 20000);
		if (current.transcription_id !== undefined && current.transcription_id !== null) {
			current = await callTool.call(this, 'transcription_get', { transcription_id: Number(current.transcription_id) }, itemIndex);
		} else if (current.job_id) {
			current = await callTool.call(this, 'jobs_get', { job_id: String(current.job_id) }, itemIndex);
		} else {
			break;
		}
	}
	if (String(current.status) === 'failed') {
		throw new NodeOperationError(this.getNode(), `AnyToSpeech job failed: ${JSON.stringify(current.error || current.message || '')}`, {
			itemIndex,
		});
	}
	return current;
}

/** Download the audio artifacts of a finished result into n8n binary properties. */
export async function downloadArtifacts(
	this: IExecuteFunctions,
	payload: IDataObject,
	binaryPrefix: string,
	formatFilter: string,
): Promise<Record<string, IBinaryData>> {
	const artifacts = ((payload.artifacts as IDataObject[] | undefined) || []).filter((a) => {
		if (!a.url) return false;
		if (!formatFilter || formatFilter === 'all') return true;
		const fmt = String(a.format || String(a.url).split('?')[0].split('.').pop() || '').toLowerCase();
		return fmt === formatFilter;
	});
	const out: Record<string, IBinaryData> = {};
	let index = 0;
	for (const artifact of artifacts) {
		const url = String(artifact.url);
		const buffer = (await this.helpers.httpRequest({
			method: 'GET',
			url,
			encoding: 'arraybuffer',
			json: false,
		})) as ArrayBuffer;
		const fileName = decodeURIComponent(url.split('?')[0].split('/').pop() || `audio-${index}`);
		const key = index === 0 ? binaryPrefix : `${binaryPrefix}_${index}`;
		out[key] = await this.helpers.prepareBinaryData(Buffer.from(buffer), fileName);
		index += 1;
	}
	return out;
}
