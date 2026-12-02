/**
 * The chat an agent-bound schedule writes its runs into stays reachable from
 * the run's card and the schedule's history, but is not one of the person's
 * chats: a routine every few minutes would otherwise fill Recents. Every list of
 * the person's chats applies this one predicate to its conversations table.
 * A plain schedule's chat has no agent and stays listed.
 */
export function notAgentScheduleRunChatSql(conversation: string): string {
  return `not (
    ${conversation}.agent_id is not null
    and exists (
      select 1
        from scheduled_task_runs schedule_run
        join scheduled_tasks schedule_task on schedule_task.id = schedule_run.task_id
       where schedule_run.answer_conversation_id = ${conversation}.id
         and schedule_task.agent_id is not null
    )
  )`;
}
