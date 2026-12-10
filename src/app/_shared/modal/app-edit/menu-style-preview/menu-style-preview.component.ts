import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { IconProp } from '@fortawesome/fontawesome-svg-core';
import { PreviewFrameComponent } from '../preview/preview-frame.component';
import { buildPreviewDocument, cssText, escapeHtml, iconHtml } from '../preview/preview.utils';

interface PreviewMenuGroup {
  title: string;
  items: { label: string; icon: IconProp; active?: boolean }[];
}

/** Runtime `app-nav` layout from leap-run, recreated so Custom Menu Style CSS can be previewed in place. */
const MENU_CSS = `
.wrapper { height: 100%; }
.sidemenu { display: flex; }
.sidemenu .app-nav {
  position: relative;
  flex-shrink: 0;
  min-width: 270px;
  max-width: 270px;
  height: 100%;
}
.app-nav {
  display: flex;
  flex-direction: column;
  overflow: hidden;
  color: #f8f9fa;
  background: #0747a6;
}
.app-info { flex-shrink: 0; }
.app-info a { text-decoration: none; }
.app-user { max-width: 270px; padding: 3px; margin-left: -3px; border-radius: 24px; }
.app-user:hover { background: rgba(255, 255, 255, 0.2); }
.app-menu { flex: 1; padding-bottom: 1rem; overflow-y: auto; }
.content { flex: 1; height: 100%; overflow: auto; background: var(--bs-tertiary-bg); }
.dark-mode-toggle { flex-shrink: 0; color: inherit; font-size: 0.8em; box-shadow: 0 -1px 0 rgba(255, 255, 255, 0.1); }
.menu { color: #fff; }
.menu .menu-heading { padding: 0.7rem 1rem; font-size: 0.9rem; font-weight: 500; cursor: pointer; }
.menu .menu-heading fa-icon { opacity: 0.5; }
.menu a {
  position: relative;
  display: block;
  padding: 0.7rem 1rem;
  color: #fff;
  font-size: 0.9rem;
  font-weight: 500;
  text-align: left;
  text-decoration: none;
}
.menu a fa-icon { display: inline-block; min-width: 1.5rem; color: rgba(255, 255, 255, 0.5); }
.menu a.active { background: rgba(0, 0, 0, 0.1); }
.menu-text { margin-left: 28px; }
.menu-items fa-icon { float: left; }

.topnav { display: flex; flex-direction: column; }
.topnav .app-nav { position: relative; flex-grow: 0; overflow: visible; text-align: center; }
.topnav .app-menu { flex: none; padding-bottom: 0; overflow: visible; }
.topnav .menu { position: relative; display: inline-block; }
.topnav .menu-items { display: none; }
.topnav .app-user {
  position: absolute;
  top: 8px;
  right: 55px;
  width: max-content;
  max-width: 36px;
  overflow: hidden;
  white-space: nowrap;
}
`;

const MENU_GROUPS: PreviewMenuGroup[] = [
  {
    title: 'Main',
    items: [
      { label: 'Home', icon: 'house', active: true },
      { label: 'Requests', icon: 'inbox' }
    ]
  },
  {
    title: 'Manage',
    items: [
      { label: 'Users', icon: 'users' },
      { label: 'Settings', icon: 'gear' }
    ]
  }
];

@Component({
  selector: 'app-menu-style-preview',
  template: `<app-preview-frame [doc]="srcdoc()" title="Menu preview" [height]="370"
    [scale]="0.75"></app-preview-frame>`,
  imports: [PreviewFrameComponent],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class MenuStylePreviewComponent {

  menuCss = input<string>('');
  theme = input<string | null>(null);
  title = input<string>('');
  description = input<string>('');
  layout = input<string>('sidemenu');

  readonly srcdoc = computed(() => {
    // Theme colour is applied first, matching the runtime where menuCss is layered on top of it.
    const theme = this.theme();
    const navCss = `.app-nav {\n${theme ? `background-color: ${escapeHtml(theme)};\n` : ''}${cssText(this.menuCss())}\n}`;
    return buildPreviewDocument({ body: this.buildBody(), css: `${MENU_CSS}\n${navCss}` });
  });

  private buildBody(): string {
    const topnav = this.layout() === 'topnav';
    const title = escapeHtml(this.title() || 'App Title');
    const description = this.description();
    return `<div class="wrapper ${topnav ? 'topnav' : 'sidemenu'}">
  <div class="app-nav">
    <div class="app-info p-3">
      <div class="app-title position-relative">
        <a class="text-white text-decoration-none" href="#"><h4 class="mb-0 pe-4">${title}</h4></a>
        ${description ? `<div class="mt-2 pe-4">${escapeHtml(description)}</div>` : ''}
      </div>
      <a class="app-user mt-3 d-block text-white" href="#">
        <img src="assets/img/avatar-big.png" class="rounded-circle me-2 float-start" width="36" height="36" alt="">
        <div class="nobreak" style="margin-left:40px;padding-top:5px;">user@example.com</div>
        <div class="clearfix"></div>
      </a>
    </div>
    <div class="app-menu position-relative">
      ${MENU_GROUPS.map(group => this.buildGroup(group)).join('')}
      <div class="clearfix"></div>
    </div>
    <div class="dark-mode-toggle text-end" style="height:50px;overflow:hidden;padding:15px;">
      <fa-icon>${iconHtml('toggle-off')}</fa-icon>
    </div>
  </div>
  <div class="content">
    <div class="p-4">
      <h5 class="mb-1">Content area</h5>
      <div class="small text-body-secondary">Custom Menu Style CSS is applied to the navigation panel.</div>
    </div>
  </div>
</div>`;
  }

  private buildGroup(group: PreviewMenuGroup): string {
    const items = group.items.map(item => `
        <div>
          <a href="#"${item.active ? ' class="active"' : ''}>
            <fa-icon>${iconHtml(item.icon)}</fa-icon>
            <div class="menu-text">${escapeHtml(item.label)}</div>
          </a>
        </div>`).join('');
    return `
      <div class="menu">
        <div class="menu-heading d-flex justify-content-between align-items-center px-3">
          ${escapeHtml(group.title)}
          <fa-icon class="ms-1">${iconHtml('angle-down')}</fa-icon>
        </div>
        <div class="menu-items mb-1">${items}
        </div>
      </div>`;
  }
}
