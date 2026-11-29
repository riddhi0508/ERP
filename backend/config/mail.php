<?php
// Outgoing e-mail settings for the ERP (used by api/email_api.php for Quotation, Proforma Invoice and Purchase Order).
//
// Gmail / Google Workspace: turn on 2-Step Verification for the sending account, then create an "App password"
// (Google Account -> Security -> App passwords) and paste it below. The normal Gmail password will NOT work.
return [
    'host'       => 'smtp.gmail.com',
    'port'       => 587,
    'secure'     => 'tls',                 // 'tls' (port 587) or 'ssl' (port 465)
    'username'   => 'info@rajyogind.com',
    'password'   => 'PUT-APP-PASSWORD-HERE',
    'from_email' => 'info@rajyogind.com',
    'from_name'  => 'Rajyog Industries',
    'reply_to'   => '',                    // optional
    'bcc'        => '',                    // optional: a copy of every mail goes here (e.g. a mailbox you keep for records)
];
