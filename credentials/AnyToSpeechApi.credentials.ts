import type {
	IAuthenticateGeneric,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class AnyToSpeechApi implements ICredentialType {
	name = 'anyToSpeechApi';

	displayName = 'AnyToSpeech API';

	icon = { light: 'file:anytospeech.light.svg', dark: 'file:anytospeech.dark.svg' } as const;

	documentationUrl = 'https://anytospeech.com/integrations';

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			required: true,
			placeholder: 'ats_...',
			description:
				'Create a key at https://anytospeech.com/integrations (Integration keys). It starts with ats_.',
		},
		{
			displayName: 'Base URL',
			name: 'baseUrl',
			type: 'string',
			default: 'https://anytospeech.com',
			description: 'Leave as is unless AnyToSpeech support gives you another address',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				Authorization: '=Bearer {{$credentials.apiKey}}',
			},
		},
	};

	test: ICredentialTestRequest = {
		request: {
			baseURL: '={{$credentials.baseUrl}}',
			url: '/api/v1/account',
			method: 'GET',
		},
	};
}
