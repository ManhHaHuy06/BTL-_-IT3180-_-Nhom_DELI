UPDATE support_tickets t
SET t.status = 'IN_PROGRESS', t.updated_at = t.updated_at
WHERE t.status = 'OPEN' AND (
    t.assigned_agent_id IS NOT NULL OR EXISTS (
        SELECT 1 FROM support_messages m WHERE m.ticket_id = t.ticket_id
        AND m.sender_id <> t.customer_id AND m.message_type <> 'SYSTEM'
    )
);
