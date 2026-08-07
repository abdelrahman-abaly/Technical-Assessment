# Implementation Notes

## 1. What I changed

### Task 1 – Fixed the two initial issues

* **`diff.util.ts`**

  The original diff logic only compared the line item's `unitPrice`. Because of that, changing the `quantity` or `description` while keeping the same price still marked the item as `unchanged`.

  I updated the comparison to include `unitPrice`, `quantity`, and `description`, so the diff now detects every meaningful change made to a line item.

* **`cr-detail.component.ts`**

  The `canApprove` check originally depended only on the request status (`PENDING_APPROVAL`). This meant that any signed-in user, including a read-only viewer, could see an enabled Approve button.

  Instead of introducing new permission logic, I reused the existing `canApprovePolicy()` helper from `common/permissions.ts`. Approval is now allowed only when the request is pending **and** the current user has the required permission.

---

### Task 2 – List UI

Implemented the `visibleRows` getter in `cr-list.component.ts`.

When the selected filter is `ALL`, the component returns every loaded change request. Otherwise, it filters the existing data by the selected status before rendering.

The loading, loaded, empty, and error states were already implemented correctly. I did add one small addition on top of them: a `hasNoFilterMatches` getter that distinguishes "the org has no change requests at all" (the existing `empty` state) from "the org has change requests, but none match the current filter." Without it, filtering to a status with zero matches silently rendered an empty table with no explanation.

The "no matches" message uses its own `cr-list__no-match` class (kept visually identical to `cr-list__empty` for now) rather than reusing `cr-list__empty`, since the two represent different states and giving them separate class names avoids confusing them later.

---

### Task 3 – Detail UI

* **Timeline**

  Updated the `timeline` getter to return a sorted copy of the audit history instead of modifying the original array. The timeline is now always displayed in chronological order, starting with the oldest entry.

* **Reject permissions**

  `canReject` had the same permission issue as `canApprove`; it only checked the request status.

  Since the permission model only defines read (`r`), approve (`a`), and apply (`x`) policies, I reused `canApprovePolicy()` for both approve and reject actions instead of introducing a new permission outside the provided contract.

* **Reject validation**

  Added `Validators.required` plus a custom `notBlankValidator` to the rejection reason control, so a reason made only of whitespace is treated as invalid, not just an empty string. The reason is also trimmed (`.trim()`) before it's sent to the API. As a result, the Reject button stays disabled until the user enters a real, non-blank reason.

* **Permission logic extraction**

  Extracted the shared status/policy checks behind `canApprove` and `canReject` into two private getters, `isActionableStatus` and `hasApprovePolicy`, so the "pending status + approve policy" rule is defined once instead of being duplicated across both public getters.

* **Approve flow**

  Added guard clauses to prevent invalid or duplicate submissions. Before calling the API, the component enters the submitting state and clears any previous action error.

  If the request succeeds, the returned `CrDetail` replaces the current state. If it fails, only `actionError` is updated, allowing the user to continue viewing the loaded change request instead of losing the page state.

  The `submitting` flag is always reset inside a `finally` block.

* **Reject flow**

  Implemented the same submission flow as `approve()`, with an additional validation check for the rejection reason.

  If the control is invalid, it is marked as touched so the validation message becomes visible. After a successful rejection, the input is reset and the updated detail returned by the API replaces the current state.

---

### Task 5 – Tests

Added new tests across the existing spec files (20 tests in total, all passing).

**`cr-list.component.spec.ts`**

* Verified that filtering updates the rendered rows correctly.
* Verified that switching back to `ALL` restores the complete list.
* Verified that a filter with zero matches shows the "no matches" message instead of an empty table.

(The filter/reset behavior was originally one test; I later split it into two focused tests — one per behavior — so each failure points directly at what broke.)

**`cr-detail.component.spec.ts`**

* Verified that the diff panel renders the correct change type and before/after values.
* Verified that the timeline is displayed in chronological order.
* Verified that read-only users cannot access the reject action.
* Verified that a rejection reason is required before submission.
* Verified that a whitespace-only reason is also treated as invalid.
* Verified that the reason is trimmed before being sent to the API.
* Verified that a successful reject updates both the request status and the audit timeline.
* Verified that failed approve/reject actions display an error while keeping the previously loaded request visible.
* Verified that duplicate approve requests are ignored while another approval is already in progress.

---

## 2. Component & State Model

The application is built around two main components: `CrListComponent` and `CrDetailComponent`.

`CrListComponent` is responsible for loading the available change requests, displaying them, applying the selected status filter, and emitting the selected request through an `@Output()` event. Its data is managed using `ViewState<CrSummary[]>`, allowing the component to represent loading, loaded, empty, and error states without introducing additional state management.

`CrDetailComponent` receives the selected request ID as an `@Input()`, loads the full request details, computes the diff, renders the audit timeline, and exposes the approve or reject actions when the user is allowed to perform them.

Like the list component, it stores its data in `ViewState<CrDetail>`. Action requests (approve/reject) are handled separately through a dedicated `submitting` flag and an `actionError` property. Keeping action state separate from loading state allows an action failure to display an error without replacing the already-loaded request with an error screen.

User information comes from `SessionService`, while permissions are determined using the existing permission helpers. Both approve and reject actions depend on two conditions:

* the request must be in the `PENDING_APPROVAL` state;
* the current user must have the required approval policy.

This keeps the permission logic centralized instead of duplicating checks inside each action method.

---

## 3. Invariants

During the implementation I tried to preserve a few rules that should always remain true regardless of the execution path.

| Invariant                                                             | Implementation                                                                                                |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Only pending requests can be approved or rejected.                    | `canApprove` and `canReject` both require `detail.status === 'PENDING_APPROVAL'`.                             |
| Only users with the required permission can perform approval actions. | Both getters also rely on `canApprovePolicy(session.user)`.                                                   |
| Read-only users should not see actionable reject controls.            | The reject section is conditionally rendered with `*ngIf="canReject"` instead of simply disabling the button. |
| Reject always requires a non-blank reason (whitespace alone doesn't count). | `rejectControl` uses `Validators.required` and a custom `notBlankValidator`; the reason is also trimmed before it's sent to the API. |
| Duplicate submissions should never happen.                            | Both action methods immediately return if `submitting` is already `true`.                                     |
| A failed action should never discard the loaded request.              | Failures only update `actionError`; the current `ViewState` remains unchanged.                                |
| The component should always leave the submitting state.               | Both action methods reset `submitting` inside a `finally` block.                                              |
| Rendering helpers should never mutate source data.                    | The diff is computed into a new array, and the timeline sorts a shallow copy of the audit history.            |
| A filter matching zero rows should never look identical to "no data at all". | `hasNoFilterMatches` shows a distinct message and hides the table when the org has data but the filter excludes all of it. |

## 4. Testing Strategy

I focused on testing the behavior that users actually interact with instead of testing component internals. Most assertions verify the rendered DOM, including button states, rendered text, CSS classes, and `data-*` attributes. This makes the tests closer to real user behavior and aligns with the goals of the assessment.

For the component tests, I followed the existing `render()` and `flush()` pattern already used in the project. This allowed the tests to exercise the same asynchronous flow used by the application without introducing fake timers or unnecessary mocking.

For approve and reject scenarios, I injected the real `CrApiService` through `TestBed` and used its built-in `latencyMs` and `failNext` controls to simulate successful and failed requests. This kept the tests deterministic while avoiding artificial delays.

One issue I ran into was that increasing `latencyMs` before the initial page load also delayed the component's first request. Since the helper only waited for a single event loop cycle, the component hadn't finished loading yet, causing one of the tests to fail unexpectedly. I fixed this by changing the API behavior only after the initial load completed, allowing the component to reach a stable state before testing the action methods.

Several detail-component tests needed the injected `CrApiService` (to set `failNext`/`latencyMs` or spy on a method before triggering an action), which meant repeating the same `TestBed` setup and initial-load boilerplate. I extracted that into a `createFixture()` helper that returns both the `fixture` and the `api`, and kept the simpler `render()` helper (returning just the `fixture`) for tests that only need to read the rendered output.

The diff utility is tested separately through pure unit tests because it doesn't depend on Angular or the DOM.

Given the scope of the assessment, I didn't add end-to-end tests. I also didn't expand the existing list loading/error tests since my changes were limited to the filtering logic and that behavior is already covered by the new filter tests.

---

## 5. Assumptions

During the implementation I made a few assumptions based on the provided codebase and requirements.

* **Approve and Reject use the same permission.**

  The permission model only defines `read`, `approve`, and `apply` actions. Since there isn't a dedicated reject permission, I assumed that a user who is allowed to approve a change request is also allowed to reject it. Instead of extending the permission model, I reused the existing `canApprovePolicy()` helper.

* **The list and detail views manage their own state independently.**

  Approving or rejecting a request updates the detail view but doesn't automatically refresh the already-loaded list. Based on the project README, I treated this as outside the scope of the exercise since both components own separate `ViewState` instances. In a real application, I would solve this with shared state management or by refreshing the list after a successful action.

* **The API response becomes the new source of truth.**

  After a successful approve or reject operation, I update the component using the `CrDetail` returned by the API instead of triggering another load request. The mock API already returns the fully updated object, so making another request would only introduce unnecessary work and a brief loading state.

---

## 6. Where I Used AI

I used Cursor as a development assistant throughout the assessment, working through it as a guided, step-by-step process rather than having it generate the solution outright.

For each task, it walked me through the relevant code and the acceptance criteria first, then talked through the shape of the fix or feature (which guard conditions to add, what an action method's success/failure path should look like, what a test should assert) before I wrote the actual code myself. It also helped me debug one test failure I introduced myself: setting `latencyMs` before the initial load also delayed that first request, so my `flush()` helper resolved before the load finished and a duplicate-call test reported zero calls instead of one.

Every change that ended up in the submission was reviewed and typed by me. I adjusted suggestions when they didn't fit, ran the app in the browser after each task to confirm the behavior, and re-ran the full test suite before moving to the next piece of work. I'm able to explain and modify every part of this submission.

---

## 7. What I'd Improve With More Time

If I had more time, there are a few areas I would improve beyond the assessment requirements.

* Refresh the list automatically after a successful approve or reject action so both screens always stay synchronized.

* Add more failure-path tests for the list component to match the coverage already added for the detail component.

* If the application continued to grow, I'd also consider introducing a shared state layer between the list and detail views to simplify data synchronization and reduce duplicate loading logic.
