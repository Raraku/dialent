import { requireOptionalNativeModule } from 'expo';
export async function copyDiagnostics(text: string): Promise<boolean> {
  const module = requireOptionalNativeModule<{ copyDiagnostics(value: string): Promise<void> }>(
    'ReparteeStorage',
  );
  try {
    if (!module?.copyDiagnostics) return false;
    await module.copyDiagnostics(text);
    return true;
  } catch {
    return false;
  }
}
