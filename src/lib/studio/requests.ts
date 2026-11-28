/** What the pages send to `POST /studio/api/sources` as JSON. Files go as `multipart/form-data` instead. */
export type NewSourceRequest =
	| { kind: 'website'; url: string; guidelineUrl?: string }
	| { kind: 'social'; url: string }
	| { kind: 'text'; text: string; name?: string };
