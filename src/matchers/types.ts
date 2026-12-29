export interface RecordedRequest {
  readonly method: string;
  readonly url: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly bodyHash: string;
}

export interface RecordedResponse {
  readonly status: number;
  readonly statusText: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly body: string;
}

export interface CassetteEntry {
  readonly key: string;
  readonly request: RecordedRequest;
  readonly response: RecordedResponse;
  readonly recordedAt: string;
}

export interface CassetteFile {
  readonly version: 1;
  readonly entries: CassetteEntry[];
}

export interface RequestMatcher {
  readonly name: string;
  normalizeBody?(body: string): string;
  keyPart(req: RecordedRequest): string;
}
