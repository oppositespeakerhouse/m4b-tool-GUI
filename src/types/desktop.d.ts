export interface DesktopStudioBridge {
  isDesktop: boolean;
  pickDirectory: () => Promise<string | null>;
  revealPath: (targetPath: string) => Promise<boolean>;
}

declare global {
  interface Window {
    desktopStudio?: DesktopStudioBridge;
  }
}

export {};
