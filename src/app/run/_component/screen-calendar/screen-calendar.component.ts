// Copyright (C) 2018 Razif Baital
// 
// This file is part of LEAP.
// 
// LEAP is free software: you can redistribute it and/or modify
// it under the terms of the GNU General Public License as published by
// the Free Software Foundation, either version 2 of the License, or
// (at your option) any later version.
// 
// LEAP is distributed in the hope that it will be useful,
// but WITHOUT ANY WARRANTY; without even the implied warranty of
// MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
// GNU General Public License for more details.
// 
// You should have received a copy of the GNU General Public License
// along with LEAP.  If not, see <http://www.gnu.org/licenses/>.

import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { FullCalendarModule } from '@fullcalendar/angular';
import classicTheme from '@fullcalendar/angular/themes/classic';
import dayGridPlugin from '@fullcalendar/angular/daygrid';
import timeGridPlugin from '@fullcalendar/angular/timegrid';
import listPlugin from '@fullcalendar/angular/list';

/**
 * Thin wrapper around FullCalendar.
 * Keeping it in a separate component lets the run screen load it through
 * `@defer`, so the FullCalendar bundle stays out of the initial screen payload.
 */
const CALENDAR_PLUGINS = [classicTheme, dayGridPlugin, timeGridPlugin, listPlugin];

@Component({
  selector: 'app-screen-calendar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FullCalendarModule],
  template: `
    <full-calendar [options]="options()" [deepChangeDetection]="true">
      <ng-template #eventContent let-arg>
        <div class="px-1" [innerHtml]="arg.event.title"></div>
      </ng-template>
    </full-calendar>
  `
})
export class ScreenCalendarComponent {
  readonly config = input<any>({});

  readonly options = computed(() => ({ ...this.config(), plugins: CALENDAR_PLUGINS }));
}
