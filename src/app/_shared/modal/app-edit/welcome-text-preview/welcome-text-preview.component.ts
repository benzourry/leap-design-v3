import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { IconProp } from '@fortawesome/fontawesome-svg-core';
import { baseApi } from '../../../constant.service';
import { PreviewFrameComponent } from '../preview/preview-frame.component';
import { buildPreviewDocument, escapeHtml, iconHtml } from '../preview/preview.utils';

export interface PreviewSignin {
  key: string;
  label: string;
  icon: IconProp;
}

/** Runtime login layout from leap-run, recreated so App Welcome Text markup can be previewed in place. */
const LOGIN_CSS = `
app-login {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 100%;
}
app-login .wrapper-in { max-width: 270px; width: 250px; }
app-login .rounded-50 { border-radius: 2rem; }
app-login .w-unset { box-sizing: border-box; }
app-login .btn .svg-inline--fa { font-size: 1.2em; line-height: 1.2em; }
`;

@Component({
  selector: 'app-welcome-text-preview',
  template: `<app-preview-frame [doc]="srcdoc()" title="Login preview" [height]="360"
    [scale]="0.75"></app-preview-frame>`,
  imports: [PreviewFrameComponent],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class WelcomeTextPreviewComponent {

  welcomeText = input<string>('');
  logo = input<string | null>(null);
  providers = input<PreviewSignin[]>([]);
  emailEnabled = input<boolean>(false);
  privacyPolicy = input<string>('');

  readonly srcdoc = computed(() => this.buildSrcdoc());

  private buildSrcdoc(): string {
    const providers = this.providers();
    const emailEnabled = this.emailEnabled();
    const logo = this.logo();
    const privacyPolicy = this.privacyPolicy();

    const logoMarkup = logo
      ? `<img id="img-logo" class="mb-3" src="${escapeHtml(`${baseApi}/app/logo/${logo}`)}" style="max-width:240px" alt="">`
      : `<img id="img-logo" class="mb-3" src="assets/icons/logo.svg" width="150" alt="">`;

    const loginButtons = providers.map(provider => `
        <button type="button" id="btn-login-${escapeHtml(provider.key)}"
          class="btn text-start rounded-pill btn-primary my-1 px-2 pr-3 w-100">
          ${iconHtml(provider.icon)} Login with ${escapeHtml(provider.label)}
        </button>`).join('');

    const emailForm = emailEnabled ? `
        <p class="text-center py-2 my-1">${providers.length ? 'or sign in using email' : 'Sign in using email'}</p>
        <div class="d-flex flex-column wrapper-in">
          <form>
            <div>
              <input id="input-signup-email" class="form-control rounded-50 my-1 w-unset" type="text" placeholder="Email">
              <input id="input-signup-password" class="form-control rounded-50 my-1 w-unset" type="password" placeholder="Password">
            </div>
            <div class="text-center d-flex justify-content-between">
              <button id="btn-login-local" type="button" class="btn text-left rounded-pill btn-primary m-1 px-3">Log In</button>
              <button id="btn-signup-local" type="button" class="btn text-left rounded-pill btn-outline-secondary m-1 px-3">Sign Up</button>
            </div>
          </form>
        </div>` : '';

    const privacyNotice = privacyPolicy ? `
        <div class="small m-2 text-center">By signing in, you agree to <br> our
          <a href="${escapeHtml(privacyPolicy)}" target="_blank" rel="noreferrer">Privacy Policy</a></div>` : '';

    const body = `
<app-login>
  <div class="d-flex justify-content-center align-items-center flex-column wrapper m-a p-3">
    ${logoMarkup}
    <div class="wrapper-in text-center">
      ${this.welcomeText() ?? ''}
      ${loginButtons}
    </div>
    ${emailForm}
    ${privacyNotice}
  </div>
</app-login>`;

    return buildPreviewDocument({ body, css: LOGIN_CSS });
  }
}
