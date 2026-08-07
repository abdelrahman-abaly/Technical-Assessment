import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CrDetailComponent } from './cr-detail.component';
import { SessionService } from '../../session/session.service';
import { users } from '../../api/fixtures';
import { ReqUser } from '../../models/cr.models';
import { CrApiService } from '../../api/cr-api.service';

const flush = () => new Promise((r) => setTimeout(r, 0));

async function render(user: ReqUser, id: string): Promise<ComponentFixture<CrDetailComponent>> {
	TestBed.configureTestingModule({
		imports: [CrDetailComponent],
		providers: [{ provide: SessionService, useValue: { user } }],
	});
	await TestBed.compileComponents();
	const fixture = TestBed.createComponent(CrDetailComponent);
	fixture.componentInstance.id = id;
	fixture.detectChanges(); // ngOnInit -> load()
	await flush(); // let the mock API resolve
	fixture.detectChanges(); // render the loaded state
	return fixture;
}

describe('CrDetailComponent', () => {
	it('loads and renders the change request title', async () => {
		const fixture = await render(users.approver, 'CR-1');
		expect(fixture.nativeElement.querySelector('.cr-detail__header h2').textContent).toContain('Add 1 unit of SKU-A');
	});

	it('disables Approve for a read-only viewer on a pending CR', async () => {
		const fixture = await render(users.viewer, 'CR-1'); // viewer: cr_r_o only; CR-1 is PENDING_APPROVAL
		const approveBtn: HTMLButtonElement = fixture.nativeElement.querySelector('.cr-actions__approve');
		expect(approveBtn.disabled).toBe(true);
	});

	it('shows an action error when approve fails and keeps the CR pending', async () => {
		TestBed.configureTestingModule({
			imports: [CrDetailComponent],
			providers: [{ provide: SessionService, useValue: { user: users.approver } }],
		});

		await TestBed.compileComponents();

		const api = TestBed.inject(CrApiService);

		const fixture = TestBed.createComponent(CrDetailComponent);
		fixture.componentInstance.id = 'CR-1';

		fixture.detectChanges();
		await flush();
		fixture.detectChanges();

		// Fail the approve call (after the initial load succeeded).
		api.failNext = true;

		await fixture.componentInstance.approve();
		await flush();
		fixture.detectChanges();

		const error = fixture.nativeElement.querySelector('.cr-actions__error');
		expect(error).not.toBeNull();
		expect(error.textContent).toContain('Network error');

		const status = fixture.nativeElement.querySelector('.cr-status');
		expect(status.getAttribute('data-status')).toBe('PENDING_APPROVAL');
		expect(status.textContent).toContain('PENDING_APPROVAL');
	});

	it('renders diff rows with the correct data-kind and content', async () => {
		const fixture = await render(users.approver, 'CR-1');

		const rows = fixture.nativeElement.querySelectorAll('.cr-diff__row');
		expect(rows.length).toBe(2);

		const changedRow = fixture.nativeElement.querySelector('.cr-diff__row[data-kind="changed"]');
		expect(changedRow).not.toBeNull();
		expect(changedRow.textContent).toContain('SKU-A');
		expect(changedRow.textContent).toContain('10 × USD 500.00');
		expect(changedRow.textContent).toContain('11 × USD 500.00');

		const unchangedRow = fixture.nativeElement.querySelector('.cr-diff__row[data-kind="unchanged"]');
		expect(unchangedRow).not.toBeNull();
		expect(unchangedRow.textContent).toContain('SKU-B');
	});

	it('renders the approval timeline in chronological order', async () => {
		const fixture = await render(users.approver, 'CR-1');

		const actions = fixture.nativeElement.querySelectorAll('.cr-timeline__action');

		expect(actions.length).toBe(3);
		expect(actions[0].textContent.trim()).toBe('CREATE');
		expect(actions[1].textContent.trim()).toBe('SUBMIT');
		expect(actions[2].textContent.trim()).toBe('SEND_FOR_APPROVAL');
	});

	it('hides the reject section entirely for a read-only viewer', async () => {
		const fixture = await render(users.viewer, 'CR-1');
		const rejectSection = fixture.nativeElement.querySelector('.cr-actions__reject');
		expect(rejectSection).toBeNull();
	});
	it('disables Reject until a reason is entered', async () => {
		const fixture = await render(users.approver, 'CR-1');

		const rejectBtn: HTMLButtonElement = fixture.nativeElement.querySelector('.cr-actions__reject-btn');
		expect(rejectBtn.disabled).toBe(true);

		fixture.componentInstance.rejectControl.setValue('Budget exceeds limit');
		fixture.detectChanges();

		expect(rejectBtn.disabled).toBe(false);
	});

	it('keeps Reject disabled when the reason is only whitespace', async () => {
		const fixture = await render(users.approver, 'CR-1');

		const rejectBtn: HTMLButtonElement = fixture.nativeElement.querySelector('.cr-actions__reject-btn');

		fixture.componentInstance.rejectControl.setValue('   ');
		fixture.detectChanges();

		expect(fixture.componentInstance.rejectControl.invalid).toBe(true);
		expect(rejectBtn.disabled).toBe(true);
	});

	it('trims the reason before sending it to the API', async () => {
		TestBed.configureTestingModule({
			imports: [CrDetailComponent],
			providers: [{ provide: SessionService, useValue: { user: users.approver } }],
		});

		await TestBed.compileComponents();

		const api = TestBed.inject(CrApiService);
		const rejectSpy = jest.spyOn(api, 'reject');

		const fixture = TestBed.createComponent(CrDetailComponent);
		fixture.componentInstance.id = 'CR-1';

		fixture.detectChanges();
		await flush();
		fixture.detectChanges();

		fixture.componentInstance.rejectControl.setValue('   Budget exceeds limit   ');
		await fixture.componentInstance.reject();
		await flush();
		fixture.detectChanges();

		expect(rejectSpy).toHaveBeenCalledWith(users.approver, 'CR-1', expect.any(String), 'Budget exceeds limit');
	});

	it('rejects a CR and updates the status and timeline', async () => {
		const fixture = await render(users.approver, 'CR-1');

		fixture.componentInstance.rejectControl.setValue('Budget exceeds limit');
		await fixture.componentInstance.reject();
		await flush();
		fixture.detectChanges();

		const status = fixture.nativeElement.querySelector('.cr-status');
		expect(status.getAttribute('data-status')).toBe('REJECTED');

		const lastNote = fixture.nativeElement.querySelector('.cr-timeline__entry:last-child .cr-timeline__note');
		expect(lastNote.textContent).toContain('Budget exceeds limit');
	});

	it('ignores a second approve call while the first is still in flight', async () => {
		TestBed.configureTestingModule({
			imports: [CrDetailComponent],
			providers: [{ provide: SessionService, useValue: { user: users.approver } }],
		});

		await TestBed.compileComponents();

		const api = TestBed.inject(CrApiService);

		const fixture = TestBed.createComponent(CrDetailComponent);
		fixture.componentInstance.id = 'CR-1';

		// Load the CR normally.
		fixture.detectChanges();
		await flush();
		fixture.detectChanges();

		// Only the approve call should be slow.
		api.latencyMs = 20;

		const approveSpy = jest.spyOn(api, 'approve');

		const firstCall = fixture.componentInstance.approve();
		const secondCall = fixture.componentInstance.approve();

		await Promise.all([firstCall, secondCall]);
		fixture.detectChanges();

		expect(approveSpy).toHaveBeenCalledTimes(1);
	});

	it('shows an action error when reject fails and keeps the CR pending', async () => {
		TestBed.configureTestingModule({
			imports: [CrDetailComponent],
			providers: [{ provide: SessionService, useValue: { user: users.approver } }],
		});

		await TestBed.compileComponents();

		const api = TestBed.inject(CrApiService);

		const fixture = TestBed.createComponent(CrDetailComponent);
		fixture.componentInstance.id = 'CR-1';

		fixture.detectChanges();
		await flush();
		fixture.detectChanges();

		// Give a valid rejection reason.
		fixture.componentInstance.rejectControl.setValue('Budget exceeds limit');

		// Fail the reject request (after the initial load succeeded).
		api.failNext = true;

		await fixture.componentInstance.reject();
		await flush();
		fixture.detectChanges();

		const error = fixture.nativeElement.querySelector('.cr-actions__error');
		expect(error).not.toBeNull();
		expect(error.textContent).toContain('Network error');

		const status = fixture.nativeElement.querySelector('.cr-status');
		expect(status.getAttribute('data-status')).toBe('PENDING_APPROVAL');
		expect(status.textContent).toContain('PENDING_APPROVAL');

		// The reject form should still be visible because the CR was not rejected.
		expect(fixture.nativeElement.querySelector('.cr-actions__reject')).not.toBeNull();
	});
});
