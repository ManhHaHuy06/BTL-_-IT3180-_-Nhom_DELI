-- ================================================================
-- HE THONG QUAN LY CHAM SOC KHACH HANG
-- MySQL 8.0+
-- Character set: utf8mb4 (ho tro tieng Viet va emoji)
-- ================================================================

-- Neu can khoi tao lai toan bo du lieu, bo comment dong sau:
-- DROP DATABASE IF EXISTS HT_QUAN_LY_CSKH;

CREATE DATABASE IF NOT EXISTS HT_QUAN_LY_CSKH
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE HT_QUAN_LY_CSKH;

-- ================================================================
-- 1. TAI KHOAN, PHAN QUYEN VA HOI VIEN
-- ================================================================

CREATE TABLE roles (
    role_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    role_code VARCHAR(50) NOT NULL UNIQUE,
    role_name VARCHAR(100) NOT NULL,
    description VARCHAR(255) NULL
) ENGINE=InnoDB;

CREATE TABLE users (
    user_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    email VARCHAR(255) NULL UNIQUE,
    phone VARCHAR(20) NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    full_name VARCHAR(150) NOT NULL,
    avatar_url VARCHAR(500) NULL,
    status ENUM('ACTIVE', 'INACTIVE', 'LOCKED') NOT NULL DEFAULT 'ACTIVE',
    last_login_at DATETIME NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT chk_users_login_identity CHECK (email IS NOT NULL OR phone IS NOT NULL)
) ENGINE=InnoDB;

CREATE TABLE user_roles (
    user_id BIGINT UNSIGNED NOT NULL,
    role_id BIGINT UNSIGNED NOT NULL,
    assigned_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, role_id),
    CONSTRAINT fk_user_roles_user FOREIGN KEY (user_id)
        REFERENCES users(user_id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_user_roles_role FOREIGN KEY (role_id)
        REFERENCES roles(role_id) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB;

CREATE TABLE customer_profiles (
    customer_id BIGINT UNSIGNED PRIMARY KEY,
    member_code VARCHAR(30) NOT NULL UNIQUE,
    date_of_birth DATE NULL,
    gender ENUM('MALE', 'FEMALE', 'OTHER') NULL,
    membership_tier ENUM('STANDARD', 'SILVER', 'GOLD', 'PLATINUM') NOT NULL DEFAULT 'STANDARD',
    loyalty_points INT UNSIGNED NOT NULL DEFAULT 0,
    total_spent DECIMAL(15,2) NOT NULL DEFAULT 0.00,
    joined_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_customer_profiles_user FOREIGN KEY (customer_id)
        REFERENCES users(user_id) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB;

CREATE TABLE customer_addresses (
    address_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    customer_id BIGINT UNSIGNED NOT NULL,
    recipient_name VARCHAR(150) NOT NULL,
    recipient_phone VARCHAR(20) NOT NULL,
    address_line VARCHAR(255) NOT NULL,
    ward VARCHAR(100) NULL,
    district VARCHAR(100) NULL,
    province VARCHAR(100) NOT NULL,
    is_default BOOLEAN NOT NULL DEFAULT FALSE,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_addresses_customer (customer_id),
    CONSTRAINT fk_addresses_customer FOREIGN KEY (customer_id)
        REFERENCES customer_profiles(customer_id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB;

-- ================================================================
-- 2. SAN PHAM VA TON KHO
-- ================================================================

CREATE TABLE categories (
    category_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    parent_id BIGINT UNSIGNED NULL,
    category_name VARCHAR(150) NOT NULL,
    description TEXT NULL,
    status ENUM('ACTIVE', 'INACTIVE') NOT NULL DEFAULT 'ACTIVE',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_categories_parent (parent_id),
    CONSTRAINT fk_categories_parent FOREIGN KEY (parent_id)
        REFERENCES categories(category_id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB;

CREATE TABLE products (
    product_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    category_id BIGINT UNSIGNED NOT NULL,
    sku VARCHAR(50) NOT NULL UNIQUE,
    barcode VARCHAR(50) NULL UNIQUE,
    product_name VARCHAR(255) NOT NULL,
    description TEXT NULL,
    unit VARCHAR(30) NOT NULL,
    sale_price DECIMAL(15,2) NOT NULL,
    stock_quantity INT UNSIGNED NOT NULL DEFAULT 0,
    image_url VARCHAR(500) NULL,
    status ENUM('ACTIVE', 'INACTIVE', 'OUT_OF_STOCK') NOT NULL DEFAULT 'ACTIVE',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_products_category (category_id),
    INDEX idx_products_name (product_name),
    CONSTRAINT chk_products_price CHECK (sale_price >= 0),
    CONSTRAINT fk_products_category FOREIGN KEY (category_id)
        REFERENCES categories(category_id) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB;

CREATE TABLE inventory_transactions (
    inventory_transaction_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    product_id BIGINT UNSIGNED NOT NULL,
    transaction_type ENUM('IMPORT', 'SALE', 'RETURN', 'ADJUSTMENT', 'CANCEL_ORDER') NOT NULL,
    quantity_change INT NOT NULL,
    reference_type VARCHAR(50) NULL,
    reference_id BIGINT UNSIGNED NULL,
    note VARCHAR(255) NULL,
    created_by BIGINT UNSIGNED NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_inventory_product_date (product_id, created_at),
    CONSTRAINT fk_inventory_product FOREIGN KEY (product_id)
        REFERENCES products(product_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_inventory_creator FOREIGN KEY (created_by)
        REFERENCES users(user_id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB;

-- ================================================================
-- 3. GIO HANG, DON HANG, THANH TOAN
-- ================================================================

CREATE TABLE carts (
    cart_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    customer_id BIGINT UNSIGNED NOT NULL,
    status ENUM('ACTIVE', 'CHECKED_OUT', 'ABANDONED') NOT NULL DEFAULT 'ACTIVE',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_carts_customer_status (customer_id, status),
    CONSTRAINT fk_carts_customer FOREIGN KEY (customer_id)
        REFERENCES customer_profiles(customer_id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB;

CREATE TABLE cart_items (
    cart_item_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    cart_id BIGINT UNSIGNED NOT NULL,
    product_id BIGINT UNSIGNED NOT NULL,
    quantity INT UNSIGNED NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_cart_items_cart_product (cart_id, product_id),
    CONSTRAINT chk_cart_items_quantity CHECK (quantity > 0),
    CONSTRAINT fk_cart_items_cart FOREIGN KEY (cart_id)
        REFERENCES carts(cart_id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_cart_items_product FOREIGN KEY (product_id)
        REFERENCES products(product_id) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB;

CREATE TABLE orders (
    order_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    order_code VARCHAR(30) NOT NULL UNIQUE,
    customer_id BIGINT UNSIGNED NULL,
    cashier_id BIGINT UNSIGNED NULL,
    order_channel ENUM('ONLINE', 'POS') NOT NULL,
    order_status ENUM('PENDING_PAYMENT', 'CONFIRMED', 'PREPARING', 'READY_FOR_DELIVERY',
                      'DELIVERING', 'DELIVERED', 'COMPLETED', 'CANCELLED', 'DELIVERY_FAILED')
                      NOT NULL DEFAULT 'PENDING_PAYMENT',
    payment_status ENUM('UNPAID', 'PENDING', 'PAID', 'FAILED', 'REFUNDED') NOT NULL DEFAULT 'UNPAID',
    recipient_name VARCHAR(150) NULL,
    recipient_phone VARCHAR(20) NULL,
    delivery_address VARCHAR(500) NULL,
    subtotal_amount DECIMAL(15,2) NOT NULL DEFAULT 0.00,
    promotion_discount DECIMAL(15,2) NOT NULL DEFAULT 0.00,
    points_discount DECIMAL(15,2) NOT NULL DEFAULT 0.00,
    points_balance_after INT UNSIGNED NULL,
    shipping_fee DECIMAL(15,2) NOT NULL DEFAULT 0.00,
    total_amount DECIMAL(15,2) NOT NULL DEFAULT 0.00,
    note VARCHAR(500) NULL,
    cancel_reason VARCHAR(255) NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    confirmed_at DATETIME NULL,
    completed_at DATETIME NULL,
    INDEX idx_orders_customer_date (customer_id, created_at),
    INDEX idx_orders_status_date (order_status, created_at),
    INDEX idx_orders_cashier_date (cashier_id, created_at),
    CONSTRAINT chk_orders_amounts CHECK (
        subtotal_amount >= 0 AND promotion_discount >= 0 AND points_discount >= 0
        AND shipping_fee >= 0 AND total_amount >= 0
    ),
    CONSTRAINT fk_orders_customer FOREIGN KEY (customer_id)
        REFERENCES customer_profiles(customer_id) ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT fk_orders_cashier FOREIGN KEY (cashier_id)
        REFERENCES users(user_id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB;

CREATE TABLE order_items (
    order_item_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    order_id BIGINT UNSIGNED NOT NULL,
    product_id BIGINT UNSIGNED NOT NULL,
    sku_snapshot VARCHAR(50) NOT NULL,
    product_name_snapshot VARCHAR(255) NOT NULL,
    unit_price DECIMAL(15,2) NOT NULL,
    quantity INT UNSIGNED NOT NULL,
    discount_amount DECIMAL(15,2) NOT NULL DEFAULT 0.00,
    line_total DECIMAL(15,2) NOT NULL,
    INDEX idx_order_items_product (product_id),
    CONSTRAINT chk_order_items_amounts CHECK (unit_price >= 0 AND quantity > 0 AND discount_amount >= 0 AND line_total >= 0),
    CONSTRAINT fk_order_items_order FOREIGN KEY (order_id)
        REFERENCES orders(order_id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_order_items_product FOREIGN KEY (product_id)
        REFERENCES products(product_id) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB;

CREATE TABLE order_status_histories (
    order_status_history_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    order_id BIGINT UNSIGNED NOT NULL,
    old_status VARCHAR(50) NULL,
    new_status VARCHAR(50) NOT NULL,
    note VARCHAR(500) NULL,
    updated_by BIGINT UNSIGNED NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_order_status_history_order_date (order_id, created_at),
    CONSTRAINT fk_order_status_histories_order FOREIGN KEY (order_id)
        REFERENCES orders(order_id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_order_status_histories_user FOREIGN KEY (updated_by)
        REFERENCES users(user_id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB;

CREATE TABLE payments (
    payment_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    order_id BIGINT UNSIGNED NOT NULL,
    payment_method ENUM('CASH', 'CARD', 'BANK_TRANSFER', 'EWALLET', 'ONLINE_GATEWAY') NOT NULL,
    amount DECIMAL(15,2) NOT NULL,
    cash_received BIGINT UNSIGNED NULL,
    payment_status ENUM('PENDING', 'SUCCESS', 'FAILED', 'REFUNDED') NOT NULL DEFAULT 'PENDING',
    provider_name VARCHAR(100) NULL,
    transaction_code VARCHAR(150) NULL UNIQUE,
    paid_at DATETIME NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_payments_order (order_id),
    CONSTRAINT chk_payments_amount CHECK (amount >= 0),
    CONSTRAINT fk_payments_order FOREIGN KEY (order_id)
        REFERENCES orders(order_id) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB;

-- ================================================================
-- 4. KHUYEN MAI VA DIEM TICH LUY
-- ================================================================

CREATE TABLE promotions (
    promotion_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    promotion_code VARCHAR(50) NOT NULL UNIQUE,
    promotion_name VARCHAR(255) NOT NULL,
    description TEXT NULL,
    promotion_type ENUM('PERCENT', 'FIXED_AMOUNT', 'BUY_X_GET_Y', 'FREE_SHIPPING') NOT NULL,
    discount_value DECIMAL(15,2) NULL,
    max_discount_amount DECIMAL(15,2) NULL,
    minimum_order_amount DECIMAL(15,2) NOT NULL DEFAULT 0.00,
    start_at DATETIME NOT NULL,
    end_at DATETIME NOT NULL,
    usage_limit INT UNSIGNED NULL,
    usage_per_customer INT UNSIGNED NULL,
    member_tier_required ENUM('STANDARD', 'SILVER', 'GOLD', 'PLATINUM') NULL,
    status ENUM('DRAFT', 'ACTIVE', 'ENDED', 'INACTIVE') NOT NULL DEFAULT 'DRAFT',
    created_by BIGINT UNSIGNED NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_promotions_status_period (status, start_at, end_at),
    CONSTRAINT chk_promotions_dates CHECK (end_at > start_at),
    CONSTRAINT chk_promotions_amounts CHECK (minimum_order_amount >= 0),
    CONSTRAINT fk_promotions_creator FOREIGN KEY (created_by)
        REFERENCES users(user_id) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB;

CREATE TABLE promotion_products (
    promotion_id BIGINT UNSIGNED NOT NULL,
    product_id BIGINT UNSIGNED NOT NULL,
    PRIMARY KEY (promotion_id, product_id),
    CONSTRAINT fk_promotion_products_promotion FOREIGN KEY (promotion_id)
        REFERENCES promotions(promotion_id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_promotion_products_product FOREIGN KEY (product_id)
        REFERENCES products(product_id) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB;

CREATE TABLE order_promotion_usages (
    usage_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    order_id BIGINT UNSIGNED NOT NULL,
    promotion_id BIGINT UNSIGNED NOT NULL,
    discount_amount DECIMAL(15,2) NOT NULL DEFAULT 0.00,
    used_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_order_promotion (order_id, promotion_id),
    INDEX idx_promotion_usages_promotion (promotion_id),
    CONSTRAINT chk_promotion_usage_amount CHECK (discount_amount >= 0),
    CONSTRAINT fk_order_promotion_usages_order FOREIGN KEY (order_id)
        REFERENCES orders(order_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_order_promotion_usages_promotion FOREIGN KEY (promotion_id)
        REFERENCES promotions(promotion_id) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB;

CREATE TABLE loyalty_transactions (
    loyalty_transaction_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    customer_id BIGINT UNSIGNED NOT NULL,
    order_id BIGINT UNSIGNED NULL,
    transaction_type ENUM('EARN', 'REDEEM', 'ADJUST', 'EXPIRE', 'REFUND') NOT NULL,
    points INT NOT NULL,
    balance_after INT UNSIGNED NOT NULL,
    description VARCHAR(255) NULL,
    created_by BIGINT UNSIGNED NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_loyalty_customer_date (customer_id, created_at),
    CONSTRAINT fk_loyalty_customer FOREIGN KEY (customer_id)
        REFERENCES customer_profiles(customer_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_loyalty_order FOREIGN KEY (order_id)
        REFERENCES orders(order_id) ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT fk_loyalty_creator FOREIGN KEY (created_by)
        REFERENCES users(user_id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB;

-- ================================================================
-- 5. GIAO NHAN
-- ================================================================

CREATE TABLE deliveries (
    delivery_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    order_id BIGINT UNSIGNED NOT NULL UNIQUE,
    delivery_staff_id BIGINT UNSIGNED NULL,
    delivery_status ENUM('WAITING_ASSIGNMENT', 'ASSIGNED', 'PICKED_UP', 'DELIVERING',
                         'DELIVERED', 'FAILED', 'RETURNED', 'CANCELLED') NOT NULL DEFAULT 'WAITING_ASSIGNMENT',
    assigned_at DATETIME NULL,
    picked_up_at DATETIME NULL,
    delivered_at DATETIME NULL,
    failure_reason VARCHAR(500) NULL,
    proof_image_url VARCHAR(500) NULL,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_deliveries_staff_status (delivery_staff_id, delivery_status),
    CONSTRAINT fk_deliveries_order FOREIGN KEY (order_id)
        REFERENCES orders(order_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_deliveries_staff FOREIGN KEY (delivery_staff_id)
        REFERENCES users(user_id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB;

CREATE TABLE delivery_status_histories (
    delivery_status_history_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    delivery_id BIGINT UNSIGNED NOT NULL,
    status VARCHAR(50) NOT NULL,
    note VARCHAR(500) NULL,
    updated_by BIGINT UNSIGNED NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_delivery_status_history_date (delivery_id, created_at),
    CONSTRAINT fk_delivery_status_histories_delivery FOREIGN KEY (delivery_id)
        REFERENCES deliveries(delivery_id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_delivery_status_histories_user FOREIGN KEY (updated_by)
        REFERENCES users(user_id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB;

-- ================================================================
-- 6. CHAM SOC KHACH HANG VA DANH GIA
-- ================================================================

CREATE TABLE support_tickets (
    ticket_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    ticket_code VARCHAR(30) NOT NULL UNIQUE,
    customer_id BIGINT UNSIGNED NOT NULL,
    order_id BIGINT UNSIGNED NULL,
    assigned_agent_id BIGINT UNSIGNED NULL,
    ticket_type ENUM('INFORMATION', 'ORDER_SUPPORT', 'COMPLAINT', 'RETURN_REFUND', 'OTHER') NOT NULL,
    subject VARCHAR(255) NOT NULL,
    status ENUM('OPEN', 'IN_PROGRESS', 'WAITING_CUSTOMER', 'RESOLVED', 'CLOSED') NOT NULL DEFAULT 'OPEN',
    priority ENUM('LOW', 'MEDIUM', 'HIGH', 'URGENT') NOT NULL DEFAULT 'MEDIUM',
    resolution_note TEXT NULL,
    closed_at DATETIME NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_support_tickets_agent_status (assigned_agent_id, status),
    INDEX idx_support_tickets_customer_date (customer_id, created_at),
    CONSTRAINT fk_support_tickets_customer FOREIGN KEY (customer_id)
        REFERENCES customer_profiles(customer_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_support_tickets_order FOREIGN KEY (order_id)
        REFERENCES orders(order_id) ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT fk_support_tickets_agent FOREIGN KEY (assigned_agent_id)
        REFERENCES users(user_id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB;

CREATE TABLE support_messages (
    message_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    ticket_id BIGINT UNSIGNED NOT NULL,
    sender_id BIGINT UNSIGNED NULL,
    message_type ENUM('TEXT', 'IMAGE', 'FILE', 'SYSTEM') NOT NULL DEFAULT 'TEXT',
    content TEXT NOT NULL,
    attachment_url VARCHAR(500) NULL,
    sent_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    read_at DATETIME NULL,
    INDEX idx_support_messages_ticket_date (ticket_id, sent_at),
    CONSTRAINT fk_support_messages_ticket FOREIGN KEY (ticket_id)
        REFERENCES support_tickets(ticket_id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_support_messages_sender FOREIGN KEY (sender_id)
        REFERENCES users(user_id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS ticket_delegations (
    delegation_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    ticket_id BIGINT UNSIGNED NOT NULL,
    sender_id BIGINT UNSIGNED NOT NULL,
    recipient_id BIGINT UNSIGNED NOT NULL,
    note TEXT NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    read_at DATETIME NULL,
    INDEX idx_delegations_received (recipient_id, read_at),
    INDEX idx_delegations_sent (sender_id, created_at),
    FOREIGN KEY (ticket_id) REFERENCES support_tickets(ticket_id) ON DELETE CASCADE,
    FOREIGN KEY (sender_id) REFERENCES users(user_id),
    FOREIGN KEY (recipient_id) REFERENCES users(user_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS ticket_reads (
    ticket_id BIGINT UNSIGNED NOT NULL,
    staff_id BIGINT UNSIGNED NOT NULL,
    last_message_id BIGINT UNSIGNED NOT NULL,
    PRIMARY KEY (ticket_id, staff_id),
    FOREIGN KEY (ticket_id) REFERENCES support_tickets(ticket_id) ON DELETE CASCADE,
    FOREIGN KEY (staff_id) REFERENCES users(user_id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE ticket_reviews (
    ticket_review_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    ticket_id BIGINT UNSIGNED NOT NULL UNIQUE,
    customer_id BIGINT UNSIGNED NOT NULL,
    rating TINYINT UNSIGNED NOT NULL,
    comment TEXT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_ticket_reviews_rating CHECK (rating BETWEEN 1 AND 5),
    CONSTRAINT fk_ticket_reviews_ticket FOREIGN KEY (ticket_id)
        REFERENCES support_tickets(ticket_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_ticket_reviews_customer FOREIGN KEY (customer_id)
        REFERENCES customer_profiles(customer_id) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB;

CREATE TABLE order_reviews (
    order_review_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    order_id BIGINT UNSIGNED NOT NULL UNIQUE,
    customer_id BIGINT UNSIGNED NOT NULL,
    rating TINYINT UNSIGNED NOT NULL,
    comment TEXT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_order_reviews_rating CHECK (rating BETWEEN 1 AND 5),
    CONSTRAINT fk_order_reviews_order FOREIGN KEY (order_id)
        REFERENCES orders(order_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_order_reviews_customer FOREIGN KEY (customer_id)
        REFERENCES customer_profiles(customer_id) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB;

CREATE TABLE product_reviews (
    product_review_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    product_id BIGINT UNSIGNED NOT NULL,
    customer_id BIGINT UNSIGNED NOT NULL,
    order_item_id BIGINT UNSIGNED NOT NULL,
    rating TINYINT UNSIGNED NOT NULL,
    comment TEXT NULL,
    status ENUM('PENDING', 'APPROVED', 'HIDDEN') NOT NULL DEFAULT 'PENDING',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_product_review_customer_item (customer_id, order_item_id),
    INDEX idx_product_reviews_product_status (product_id, status),
    CONSTRAINT chk_product_reviews_rating CHECK (rating BETWEEN 1 AND 5),
    CONSTRAINT fk_product_reviews_product FOREIGN KEY (product_id)
        REFERENCES products(product_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_product_reviews_customer FOREIGN KEY (customer_id)
        REFERENCES customer_profiles(customer_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_product_reviews_order_item FOREIGN KEY (order_item_id)
        REFERENCES order_items(order_item_id) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB;

-- ================================================================
-- 7. NHAT KY HE THONG
-- ================================================================

CREATE TABLE audit_logs (
    log_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    actor_id BIGINT UNSIGNED NULL,
    action VARCHAR(100) NOT NULL,
    entity_type VARCHAR(100) NOT NULL,
    entity_id BIGINT UNSIGNED NULL,
    old_data JSON NULL,
    new_data JSON NULL,
    ip_address VARCHAR(45) NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_audit_entity (entity_type, entity_id),
    INDEX idx_audit_actor_date (actor_id, created_at),
    CONSTRAINT fk_audit_logs_actor FOREIGN KEY (actor_id)
        REFERENCES users(user_id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB;

-- ================================================================
-- DU LIEU KHOI TAO: CAC VAI TRO HE THONG
-- ================================================================

INSERT INTO roles (role_code, role_name, description) VALUES
    ('CUSTOMER', 'Khach hang', 'Dat hang, theo doi don, danh gia va lien he CSKH'),
    ('CS_AGENT', 'Nhan vien CSKH', 'Tiep nhan va xu ly yeu cau ho tro cua khach hang'),
    ('CS_MANAGER', 'Quan ly CSKH', 'Quan ly khuyen mai, bao cao va hoat dong CSKH'),
    ('DELIVERY_STAFF', 'Nhan vien van chuyen', 'Nhan don va cap nhat ket qua giao hang'),
    ('CASHIER', 'Nhan vien thu ngan', 'Lap hoa don, thanh toan va cap nhat hoi vien');

-- ================================================================
-- CAC VIEW PHUC VU UC06 - BAO CAO VA PHAN TICH
-- ================================================================

CREATE OR REPLACE VIEW vw_customer_purchase_summary AS
SELECT
    cp.customer_id,
    cp.member_code,
    u.full_name,
    u.phone,
    COUNT(o.order_id) AS total_orders,
    COALESCE(SUM(CASE WHEN o.payment_status = 'PAID' THEN o.total_amount ELSE 0 END), 0) AS total_paid_amount,
    cp.loyalty_points,
    cp.membership_tier
FROM customer_profiles cp
JOIN users u ON u.user_id = cp.customer_id
LEFT JOIN orders o ON o.customer_id = cp.customer_id
GROUP BY cp.customer_id, cp.member_code, u.full_name, u.phone, cp.loyalty_points, cp.membership_tier;

CREATE OR REPLACE VIEW vw_product_review_summary AS
SELECT
    p.product_id,
    p.sku,
    p.product_name,
    COUNT(pr.product_review_id) AS review_count,
    COALESCE(ROUND(AVG(pr.rating), 2), 0) AS average_rating
FROM products p
LEFT JOIN product_reviews pr ON pr.product_id = p.product_id AND pr.status = 'APPROVED'
GROUP BY p.product_id, p.sku, p.product_name;

CREATE OR REPLACE VIEW vw_cskh_agent_performance AS
SELECT
    u.user_id AS agent_id,
    u.full_name AS agent_name,
    COUNT(st.ticket_id) AS assigned_ticket_count,
    SUM(st.status IN ('RESOLVED', 'CLOSED')) AS resolved_ticket_count,
    COALESCE(ROUND(AVG(tr.rating), 2), 0) AS average_customer_rating
FROM users u
JOIN user_roles ur ON ur.user_id = u.user_id
JOIN roles r ON r.role_id = ur.role_id AND r.role_code = 'CS_AGENT'
LEFT JOIN support_tickets st ON st.assigned_agent_id = u.user_id
LEFT JOIN ticket_reviews tr ON tr.ticket_id = st.ticket_id
GROUP BY u.user_id, u.full_name;

