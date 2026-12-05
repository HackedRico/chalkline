---
name: scope-a-job
description: Turns a contractor's description of a job, or a pasted quote or estimate, into a Dry Fit project with one scope line per piece of work, then gives back the contractor and customer links. Use when a contractor asks to start, set up or scope a job at an address, or pastes a quote to put in front of a customer.
---

# Scope a job in Dry Fit

Dry Fit puts a contractor's scope of work on a 3D model of the customer's building, so both sides agree on what the price covers. This skill uses the `dry-fit` tools: `start_project`, `add_scope_line`, `list_scope` and `get_links`.

## Steps

1. Read the whole description or quote first. Find the address, a short job title, and the contractor and customer names if given.
2. If the address or the job title is missing, ask for it. Do not call any tool yet.
3. Split the work into lines. One line is one distinct piece of work the customer could point at on the building. Give each line a `status`:
   - `included`: the price covers it.
   - `excluded`: the contractor says it is not part of this job ("not included", "by others", "customer to supply").
   - `done`: the work is already finished.
4. If the status of any line is unclear, ask about those lines before you call any tool. List each unclear line with the two statuses it could have.
5. Call `start_project` with the address and title, plus `contractor_name` and `customer_name` when you have them. Keep the `project_id` and the `edit_key` it returns.
6. Call `add_scope_line` once per line, one call at a time, in the order the contractor gave them. Pass the `project_id` and the `edit_key` on every call.
   - `title`: a short action on a named part, such as "Replace the front left corner board".
   - `price_dollars`: only on `included` lines, and only a price the contractor stated. Leave it out on `excluded` and `done` lines.
   - `reason`: one plain sentence the customer will read, such as "Rot along the bottom edge" or "Not part of this job". Use the contractor's words when they gave a reason.
7. Call `list_scope` and check the included total against any total the contractor stated. If they differ, say so and show both numbers.
8. Finish with both links from `start_project` or `get_links`: the contractor link for the contractor to pin each line on the model, and the customer link to send to the customer. Say that the contractor link can change the scope, so only the customer link goes to the customer.

## Rules

- Never invent a price, a line or a reason the contractor did not give. If an included line has no price, ask for it before you add that line.
- "Two corner boards at $450 each" is two lines, one per board, each at $450. Name each board by position when the contractor does ("front left"). Otherwise number them ("corner board 1", "corner board 2").
- A price for a group of work ("$900 for the corner boards") stays one line at that price. Do not split a price the contractor did not split.
- Keep tax, discounts and payment terms out of the scope lines. Mention them in your reply instead.
- The `edit_key` lets its holder change the scope. Show it only inside the contractor link.
- If a tool returns an error, read its message and do what it says. If it says the Dry Fit API is not running, tell the contractor that and stop.

## Example

Contractor: "Start a job at 7400 Baltimore Ave, College Park for trim repair. Replace two corner boards for $450 each, patch the rake board for $300, garage door trim is not included."

1. `start_project(address="7400 Baltimore Ave, College Park", title="Trim repair")` returns `project_id="p_k2m8xq"` and `edit_key="k_3fJq"`. Each call below also passes those two.
2. `add_scope_line(title="Replace corner board 1", status="included", price_dollars=450, reason="Contractor will replace this corner board.")`
3. `add_scope_line(title="Replace corner board 2", status="included", price_dollars=450, reason="Contractor will replace this corner board.")`
4. `add_scope_line(title="Patch the rake board", status="included", price_dollars=300, reason="Contractor will patch the damaged section.")`
5. `add_scope_line(title="Garage door trim", status="excluded", reason="Not part of this job.")`
6. `list_scope` shows an included total of $1,200.00.
7. Reply with the matched address, the four lines, the $1,200.00 total, the contractor link and the customer link.
