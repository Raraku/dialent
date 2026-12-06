export const deviceServicesAvailable: boolean = false;

export const accountBridge: {
  signIn(nonce: string): Promise<string | null>;
  newRequestID(): string;
} | null = null;
