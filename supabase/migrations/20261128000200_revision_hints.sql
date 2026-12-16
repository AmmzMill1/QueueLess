create policy queueless_receive_revision on realtime.messages
for select to authenticated using (
  extension = 'broadcast'
  and realtime.topic() = (select auth.jwt()->>'ql_topic')
  and realtime.topic() like 'queueless:%'
);
