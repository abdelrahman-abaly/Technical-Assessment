import { Component, Input, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { AbstractControl, FormControl, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { CrApiService } from '../../api/cr-api.service';
import { SessionService } from '../../session/session.service';
import { CrDetail, TimelineEntry } from '../../models/cr.models';
import { idle, loading, ViewState } from '../../common/view-state';
import { computeDiff, DiffRow } from '../diff.util';
import { formatMoney } from '../../common/money.util';
import { canApprovePolicy } from '../../common/permissions';

/** A reason of only whitespace doesn't count as a reason. */
function notBlankValidator(control: AbstractControl): ValidationErrors | null {
	return control.value && control.value.trim().length > 0 ? null : { required: true };
}

/**
 * Change Request DETAIL page: loads a CR and renders the diff/preview, the approval timeline, and
 * permission-aware Approve/Reject actions. `load`, the diff binding, and the template skeleton are
 * provided; the timeline ordering, permission gating, actions, and reject validation are yours.
 */
@Component({
	selector: 'app-cr-detail',
	standalone: true,
	imports: [CommonModule, ReactiveFormsModule],
	templateUrl: './cr-detail.component.html',
})
export class CrDetailComponent implements OnInit {
	@Input() id!: string;

	state: ViewState<CrDetail> = idle();
	submitting = false;
	actionError?: string;
	rejectControl = new FormControl('', {
		nonNullable: true,
		validators: [Validators.required, notBlankValidator],
	});

	constructor(private readonly api: CrApiService, private readonly session: SessionService) {}

	ngOnInit(): void {
		void this.load();
	}

	async load(): Promise<void> {
		this.state = loading();
		this.actionError = undefined;
		try {
			const detail = await this.api.getChangeRequest(this.session.user, this.id);
			this.state = { status: 'loaded', data: detail };
		} catch (err) {
			this.state = { status: 'error', data: null, error: (err as Error).message };
		}
	}

	get detail(): CrDetail | null {
		return this.state.data;
	}

	get diff(): DiffRow[] {
		return this.detail ? computeDiff(this.detail.baselineLineItems, this.detail.proposedLineItems) : [];
	}

	/** Approval timeline, oldest-first. */
	get timeline(): TimelineEntry[] {
		const audit = this.detail?.audit ?? [];

		return [...audit].sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());
	}

	/** Whether the loaded CR is in a status that permits approve/reject at all. */
	private get isActionableStatus(): boolean {
		return this.detail?.status === 'PENDING_APPROVAL';
	}

	/** Whether the current user holds an approve-scope policy (same policy gates approve and reject). */
	private get hasApprovePolicy(): boolean {
		return canApprovePolicy(this.session.user);
	}

	/** Whether the current user may approve the loaded CR. */
	get canApprove(): boolean {
		return this.isActionableStatus && this.hasApprovePolicy;
	}

	get canReject(): boolean {
		return this.isActionableStatus && this.hasApprovePolicy;
	}

	fmt(amount: number): string {
		return this.detail ? formatMoney(amount, this.detail.currency) : String(amount);
	}

	async approve(): Promise<void> {
		if (this.submitting || !this.detail || !this.canApprove) {
			return;
		}

		this.submitting = true;
		this.actionError = undefined;

		try {
			const updated = await this.api.approve(this.session.user, this.detail.id, new Date().toISOString());

			this.state = {
				status: 'loaded',
				data: updated,
			};
		} catch (err) {
			this.actionError = (err as Error).message;
		} finally {
			this.submitting = false;
		}
	}

	async reject(): Promise<void> {
		if (this.submitting || !this.detail || !this.canReject || this.rejectControl.invalid) {
			if (this.rejectControl.invalid) {
				this.rejectControl.markAsTouched();
			}
			return;
		}

		this.submitting = true;
		this.actionError = undefined;

		try {
			const updated = await this.api.reject(this.session.user, this.detail.id, new Date().toISOString(), this.rejectControl.value.trim());

			this.state = {
				status: 'loaded',
				data: updated,
			};

			this.rejectControl.reset('');
		} catch (err) {
			this.actionError = (err as Error).message;
		} finally {
			this.submitting = false;
		}
	}
}
