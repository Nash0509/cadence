import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { Share } from '@capacitor/share';
import { StatusBar, Style } from '@capacitor/status-bar';

export type HapticKind = 'light' | 'medium' | 'success';

export function isNativeApp(): boolean {
  return Capacitor.isNativePlatform();
}

export async function initNativeChrome(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await StatusBar.setStyle({ style: Style.Light });
    await StatusBar.setBackgroundColor({ color: '#FFFFFF' });
  } catch {
    // Safe fallback if plugin is unavailable in browser or older WebView
  }
}

export async function triggerHaptic(kind: HapticKind): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    if (kind === 'light') {
      await Haptics.impact({ style: ImpactStyle.Light });
    } else if (kind === 'medium') {
      await Haptics.impact({ style: ImpactStyle.Medium });
    } else {
      await Haptics.notification({ type: NotificationType.Success });
    }
  } catch {
    // Ignore haptic failures on unsupported hardware
  }
}

export async function exportTextFile(
  filename: string,
  content: string,
  mimeType: string
): Promise<'native-shared' | 'web-downloaded'> {
  if (Capacitor.isNativePlatform()) {
    const writeRes = await Filesystem.writeFile({
      path: filename,
      data: content,
      directory: Directory.Cache,
      encoding: Encoding.UTF8,
    });
    await Share.share({
      title: filename,
      url: writeRes.uri,
      dialogTitle: `Share ${filename}`,
    });
    return 'native-shared';
  }

  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
  return 'web-downloaded';
}
