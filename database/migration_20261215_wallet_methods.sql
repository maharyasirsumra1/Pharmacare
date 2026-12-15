ALTER TABLE payments MODIFY method ENUM('Cash','Card','Easypaisa','JazzCash') NOT NULL DEFAULT 'Cash';
