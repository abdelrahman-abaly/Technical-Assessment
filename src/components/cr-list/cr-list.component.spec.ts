import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CrListComponent } from './cr-list.component';
import { SessionService } from '../../session/session.service';
import { users } from '../../api/fixtures';
import { ReqUser } from '../../models/cr.models';

const flush = () => new Promise((r) => setTimeout(r, 0));

async function render(user: ReqUser): Promise<ComponentFixture<CrListComponent>> {
	TestBed.configureTestingModule({
		imports: [CrListComponent],
		providers: [{ provide: SessionService, useValue: { user } }],
	});
	await TestBed.compileComponents();
	const fixture = TestBed.createComponent(CrListComponent);
	fixture.detectChanges(); // ngOnInit -> load()
	await flush(); // let the mock API resolve
	fixture.detectChanges(); // render the loaded/empty state
	return fixture;
}

describe('CrListComponent', () => {
	it('renders a row per change request in the user org', async () => {
		const fixture = await render(users.approver);
		expect(fixture.nativeElement.querySelectorAll('.cr-list__row').length).toBe(3); // org-alpha: CR-1, CR-2, CR-3
	});

	it('shows the empty state when the org has no change requests', async () => {
		const fixture = await render({ id: 'x', orgCode: 'org-empty', policies: ['cr_r_o'] });
		expect(fixture.nativeElement.querySelector('.cr-list__empty')).not.toBeNull();
		expect(fixture.nativeElement.querySelector('.cr-list__table')).toBeNull();
	});

	it('filters the visible rows by status', async () => {
		const fixture = await render(users.approver);

		fixture.componentInstance.onFilterChange('APPLIED');
		fixture.detectChanges();

		const rows = fixture.nativeElement.querySelectorAll('.cr-list__row');
		expect(rows.length).toBe(1);
		expect(rows[0].textContent).toContain('CR-2');
	});

	it('restores the full list when the filter is set back to ALL', async () => {
		const fixture = await render(users.approver);

		fixture.componentInstance.onFilterChange('APPLIED');
		fixture.detectChanges();

		fixture.componentInstance.onFilterChange('ALL');
		fixture.detectChanges();

		const rows = fixture.nativeElement.querySelectorAll('.cr-list__row');
		expect(rows.length).toBe(3);
	});

	it('shows a "no matches" message when the filter excludes all rows', async () => {
		const fixture = await render(users.approver);

		fixture.componentInstance.onFilterChange('CANCELLED'); // no CR-1/2/3 has this status
		fixture.detectChanges();

		const message = fixture.nativeElement.querySelector('.cr-list__no-match');
		expect(message).not.toBeNull();
		expect(message.textContent).toContain('match this filter');
		expect(fixture.nativeElement.querySelector('.cr-list__table')).toBeNull();
	});
});
