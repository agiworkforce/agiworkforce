/**
 * A case's own `message` holds its title, or the last things the customer said before a
 * person was asked for. What they wrote first is the first customer row of its
 * conversation. `ticket` is the name or alias of `support_tickets` in the query.
 */
function firstCustomerMessage(ticket: string, column = 'm.body'): string {
  return `(select ${column} from public.support_handoff_messages m
             where m.session_id = ${ticket}.handoff_session_id and m.author = 'user'
             order by m.seq limit 1)`;
}

/** What the customer wrote to open the case, as their own ticket view shows it. */
export function openingMessageSql(ticket: string): string {
  return `coalesce(${firstCustomerMessage(ticket)}, ${ticket}.message)`;
}

/** Everything the case says in the customer's words, for a reader that has no thread. */
export function customerWordsSql(ticket: string): string {
  return `concat_ws(E'\\n\\n', ${ticket}.message, ${firstCustomerMessage(
    ticket,
    `case when position(m.body in ${ticket}.message) = 0 then m.body end`,
  )})`;
}
