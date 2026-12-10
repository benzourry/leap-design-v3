import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { SafePipe } from '../../../pipe/safe.pipe';

/** Sandboxed frame that renders a preview document next to its editor. */
@Component({
  selector: 'app-preview-frame',
  template: `
    <div class="preview-frame" [style.height.px]="height()">
      <iframe class="preview-frame-inner" [title]="title()" sandbox [style.zoom]="ratio()"
        [srcdoc]="doc() | safe:'html'"></iframe>
    </div>`,
  styles: `
    .preview-frame {
      border: 1px solid var(--bs-border-color);
      border-radius: 10px;
      overflow: hidden;
      background: var(--bs-tertiary-bg);
    }
    .preview-frame-inner {
      display: block;
      width: 100%;
      height: 100%;
      border: 0;
    }
  `,
  imports: [SafePipe],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class PreviewFrameComponent {
  doc = input<string>('');
  title = input<string>('Preview');
  height = input<number>(460);
  /** Shrinks the replica so a taller runtime layout still fits a shorter box. */
  scale = input<number>(1);

  protected readonly ratio = computed(() => {
    const scale = this.scale();
    return Number.isFinite(scale) && scale >= 0.5 && scale <= 1 ? scale : 1;
  });
}
