<?php
// Biometric sign-in (fingerprint / face / Windows Hello / phone passkey) uses WebAuthn. Browsers only allow it on
// HTTPS (or http://localhost), and the "rp_id" must be a real DOMAIN NAME — a bare IP address such as 192.168.1.103 cannot be used.
//
//   rp_id:           the domain the ERP is opened on, e.g. 'erp.rajyogind.com'  (no https://, no port, no path)
//   allowed_origins: the exact addresses people type in the browser, e.g. ['https://erp.rajyogind.com']
//
// Leave rp_id empty to keep biometric sign-in switched off (password sign-in keeps working either way).
return [
    'rp_id'           => '',
    'rp_name'         => 'Rajyog Industries ERP',
    'allowed_origins' => [],
];
