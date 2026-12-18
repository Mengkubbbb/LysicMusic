import type { BgSource } from './render';

/**
 * Owns a loaded background image or video element.
 * Preview uses sync(); the WebCodecs exporter uses seek() to grab exact frames.
 */
export class BackgroundController {
  kind: 'image' | 'video' | null = null;
  private image: HTMLImageElement | null = null;
  private video: HTMLVideoElement | null = null;
  private disposed = false;
  private loadToken = 0;

  async load(url: string | null, kind: 'image' | 'video' | null): Promise<void> {
    this.dispose();
    this.disposed = false;
    const token = ++this.loadToken;
    this.kind = kind;
    if (!url || !kind) return;

    if (kind === 'image') {
      const img = new Image();
      img.decoding = 'async';
      img.src = url;
      try {
        await img.decode();
      } catch {
        await new Promise<void>((resolve) => {
          if (img.complete) return resolve();
          img.onload = () => resolve();
          img.onerror = () => resolve();
        });
      }
      if (this.disposed || token !== this.loadToken) return;
      if (img.naturalWidth > 0) this.image = img;
      return;
    }

    const video = document.createElement('video');
    video.muted = true;
    video.defaultMuted = true;
    video.playsInline = true;
    video.setAttribute('playsinline', '');
    video.preload = 'auto';
    video.loop = true;
    video.src = url;
    await new Promise<void>((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        video.removeEventListener('loadeddata', finish);
        video.removeEventListener('error', finish);
        resolve();
      };
      video.addEventListener('loadeddata', finish);
      video.addEventListener('error', finish);
      window.setTimeout(finish, 10000);
      video.load();
    });
    if (this.disposed || token !== this.loadToken) {
      video.removeAttribute('src');
      return;
    }
    this.video = video;
  }

  getSource(): BgSource | null {
    if (this.kind === 'image' && this.image && this.image.naturalWidth > 0) {
      return { kind: 'image', source: this.image, width: this.image.naturalWidth, height: this.image.naturalHeight };
    }
    if (this.kind === 'video' && this.video && this.video.readyState >= 2 && this.video.videoWidth > 0) {
      return { kind: 'video', source: this.video, width: this.video.videoWidth, height: this.video.videoHeight };
    }
    return null;
  }

  /** Keeps the background video loosely in sync with the audio clock during preview. */
  sync(time: number, playing: boolean, rate = 1): void {
    const video = this.video;
    if (!video || this.kind !== 'video') return;
    const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
    const target = dur > 0 ? ((time % dur) + dur) % dur : 0;
    if (playing) {
      if (video.playbackRate !== rate) video.playbackRate = rate;
      if (Math.abs(video.currentTime - target) > 0.3) {
        try {
          video.currentTime = target;
        } catch {
          // ignore seek errors while loading
        }
      }
      if (video.paused) void video.play().catch(() => undefined);
    } else {
      if (!video.paused) video.pause();
      if (Math.abs(video.currentTime - target) > 0.05) {
        try {
          video.currentTime = target;
        } catch {
          // ignore
        }
      }
    }
  }

  /** Seeks to an exact time and resolves when the frame is decoded. Used frame-by-frame for export. */
  async seek(time: number): Promise<BgSource | null> {
    const video = this.video;
    if (!video || this.kind !== 'video') return this.getSource();
    const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
    const target = dur > 0 ? ((time % dur) + dur) % dur : 0;
    if (video.readyState < 2) return this.getSource();
    video.pause();
    if (Math.abs(video.currentTime - target) < 0.001) return this.getSource();
    await new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        video.removeEventListener('seeked', done);
        resolve();
      };
      const timer = window.setTimeout(done, 1500);
      video.addEventListener('seeked', done);
      try {
        video.currentTime = target;
      } catch {
        done();
      }
    });
    return this.getSource();
  }

  dispose(): void {
    this.disposed = true;
    this.loadToken += 1;
    if (this.video) {
      this.video.pause();
      this.video.removeAttribute('src');
      this.video.load();
      this.video = null;
    }
    this.image = null;
    this.kind = null;
  }
}
