export interface SynthesizeSpeechRequest {
  text: string;
  voiceName: string;
  model: string;
  language: string;
  styleHint?: string;
  globalStyle?: string;
  speaker?: 'narrator' | 'dialogue';
  speed?: number;
}

export interface SynthesizeSpeechResult {
  audioBuffer: Buffer;
  mimeType: string;
  sampleRate: number;
  resolvedModel: string;
}

export interface ITtsSynthesizerPort {
  readonly providerName: string;
  synthesize(request: SynthesizeSpeechRequest): Promise<SynthesizeSpeechResult>;
  testConnection(model: string, voiceName: string): Promise<{ ok: boolean; detail: string }>;
}
