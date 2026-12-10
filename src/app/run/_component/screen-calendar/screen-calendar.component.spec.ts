import { TestBed } from '@angular/core/testing';
import { ScreenCalendarComponent } from './screen-calendar.component';

describe('ScreenCalendarComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [ScreenCalendarComponent] })
      // The FullCalendar view is not under test here, and rendering it needs a real layout.
      .overrideComponent(ScreenCalendarComponent, { set: { template: '' } })
      .compileComponents();
  });

  it('keeps the screen calendar options and adds the FullCalendar plugins', () => {
    const fixture = TestBed.createComponent(ScreenCalendarComponent);
    fixture.componentRef.setInput('config', { initialView: 'dayGridMonth', height: 640 });

    const options = fixture.componentInstance.options();

    expect(options.initialView).toBe('dayGridMonth');
    expect(options.height).toBe(640);
    expect(options.plugins.length).toBe(4);
  });
});
