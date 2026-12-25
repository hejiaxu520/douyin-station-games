export interface StationAppMeta {
  id: 'bubble' | 'slice' | 'pool';
  title: string;
  subtitle: string;
  accent: string;
  tag: string;
}

export interface StationContext {
  container: HTMLElement;
  isStandalone: boolean;
  /** Safe padding insets (px relative to stage) avoiding Douyin UI chrome */
  safeInsets: {
    top: number;
    right: number;
    bottom: number;
    left: number;
  };
  openPosterPreview: (dataUrl: string, filename: string, title: string) => void;
  setStageTheme: (bg: string, ink?: string) => void;
  onCleanup: (fn: () => void) => void;
}

export interface StationApp {
  meta: StationAppMeta;
  mount: (ctx: StationContext) => void;
}
