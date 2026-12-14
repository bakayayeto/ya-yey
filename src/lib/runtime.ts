/**
 * Detect whether the app is running inside the native Tauri v2 desktop WebView
 * or as a standard browser website (e.g. deployed on Vercel).
 */
export function isTauriRuntime(): boolean {
  return (
    typeof window !== "undefined" &&
    ("__TAURI_INTERNALS__" in window || "__TAURI__" in window)
  );
}
