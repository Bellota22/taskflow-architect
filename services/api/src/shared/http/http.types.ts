export interface HttpRequest {
  originalUrl?: string;
  url: string;
  headers: { authorization?: string };
  header(name: string): string | undefined;
}

export interface HttpResponse {
  status(code: number): { json(body: unknown): void };
}
