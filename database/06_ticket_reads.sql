CREATE TABLE IF NOT EXISTS ticket_reads (
    ticket_id BIGINT UNSIGNED NOT NULL,
    staff_id BIGINT UNSIGNED NOT NULL,
    last_message_id BIGINT UNSIGNED NOT NULL,
    PRIMARY KEY (ticket_id, staff_id),
    FOREIGN KEY (ticket_id) REFERENCES support_tickets(ticket_id) ON DELETE CASCADE,
    FOREIGN KEY (staff_id) REFERENCES users(user_id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- Initialize existing conversations once, without marking new messages as read.
INSERT IGNORE INTO ticket_reads (ticket_id, staff_id, last_message_id)
SELECT t.ticket_id, staff.user_id, MAX(m.message_id)
FROM support_tickets t
JOIN support_messages m ON m.ticket_id = t.ticket_id
CROSS JOIN (
    SELECT DISTINCT ur.user_id FROM user_roles ur JOIN roles r ON r.role_id = ur.role_id
    WHERE r.role_code IN ('CS_AGENT', 'CS_MANAGER')
) staff
WHERE m.read_at IS NOT NULL OR (m.sender_id <> t.customer_id AND m.message_type <> 'SYSTEM')
GROUP BY t.ticket_id, staff.user_id;
