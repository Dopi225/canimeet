<?php

/**
 * Service d'envoi d'emails
 * Utilise la fonction mail() native de PHP
 * En production, remplacer par un service comme SendGrid, Mailgun, etc.
 */
class EmailService {
    private $config;
    private $fromEmail;
    private $fromName;
    private $smtpConfig;

    public function __construct() {
        $this->config = require __DIR__ . '/../config/config.php';
        $this->fromEmail = $this->config['email']['from_email'] ?? 'noreply@inwoof.com';
        $this->fromName = $this->config['email']['from_name'] ?? 'INWOOF';
        $this->smtpConfig = $this->config['email']['smtp'] ?? [];
    }

    /**
     * Envoie un email de réinitialisation de mot de passe
     */
    public function sendPasswordResetEmail($userEmail, $userName, $resetToken, $resetUrl) {
        $subject = 'Réinitialisation de votre mot de passe INWOOF';
        
        $message = $this->getPasswordResetEmailTemplate($userName, $resetUrl);

        return $this->sendEmail($userEmail, $userName, $subject, $message);
    }

    /**
     * Envoie un email de vérification de compte
     */
    public function sendEmailVerification($userEmail, $userName, $verifyUrl) {
        $subject = 'Vérifiez votre compte INWOOF';
        $message = $this->getEmailVerificationTemplate($userName, $verifyUrl);

        return $this->sendEmail($userEmail, $userName, $subject, $message);
    }

    private function sendEmail($userEmail, $userName, $subject, $message) {
        if ($this->isSmtpConfigured()) {
            $smtpSent = $this->sendWithSmtp($userEmail, $userName, $subject, $message);
            if ($smtpSent) {
                return true;
            }
            if (class_exists('Logger')) {
                Logger::warning('EmailService - SMTP failed, fallback to mail()', [
                    'to' => $userEmail
                ]);
            }
        }

        return $this->sendWithMail($userEmail, $subject, $message);
    }

    private function isSmtpConfigured() {
        $enabled = $this->smtpConfig['enabled'] ?? true;
        if ($enabled === false || $enabled === 'false' || $enabled === '0') {
            return false;
        }
        $host = $this->smtpConfig['host'] ?? null;
        $username = $this->smtpConfig['username'] ?? null;
        $password = $this->smtpConfig['password'] ?? null;

        return !empty($host) && !empty($username) && !empty($password);
    }

    private function sendWithMail($userEmail, $subject, $message) {
        $headers = [
            'MIME-Version: 1.0',
            'Content-type: text/html; charset=UTF-8',
            'From: ' . $this->fromName . ' <' . $this->fromEmail . '>',
            'Reply-To: ' . $this->fromEmail,
            'X-Mailer: PHP/' . phpversion()
        ];

        return mail($userEmail, $subject, $message, implode("\r\n", $headers));
    }

    private function sendWithSmtp($userEmail, $userName, $subject, $message) {
        $autoloadPath = __DIR__ . '/../vendor/autoload.php';
        if (!file_exists($autoloadPath)) {
            return false;
        }

        require_once $autoloadPath;

        try {
            $mail = new \PHPMailer\PHPMailer\PHPMailer(true);
            $mail->isSMTP();
            $mail->Host = $this->smtpConfig['host'];
            $mail->SMTPAuth = true;
            $mail->Username = $this->smtpConfig['username'];
            $mail->Password = $this->smtpConfig['password'];
            $mail->Port = (int)($this->smtpConfig['port'] ?? 587);
            $mail->SMTPAutoTLS = true;

            $encryption = strtolower((string)($this->smtpConfig['encryption'] ?? 'tls'));
            if (in_array($encryption, ['ssl', 'tls'], true)) {
                $mail->SMTPSecure = $encryption;
            }

            $mail->CharSet = 'UTF-8';
            $mail->setFrom($this->fromEmail, $this->fromName);
            $mail->addAddress($userEmail, $userName);
            $mail->addReplyTo($this->fromEmail, $this->fromName);
            $mail->Subject = $subject;
            $mail->isHTML(true);
            $mail->Body = $message;
            $mail->AltBody = strip_tags($message);

            return $mail->send();
        } catch (\Exception $e) {
            if (class_exists('Logger')) {
                Logger::warning('EmailService - SMTP send error', [
                    'error' => $e->getMessage()
                ]);
            }
            return false;
        }
    }

    /**
     * Template HTML pour l'email de réinitialisation
     */
    private function getPasswordResetEmailTemplate($userName, $resetUrl) {
        return '
<!DOCTYPE html>
<html lang="fr">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Réinitialisation de mot de passe - INWOOF</title>
    <style>
        body {
            font-family: "Nunito", Arial, sans-serif;
            line-height: 1.6;
            color: #212121;
            background-color: #E0F7FA;
            margin: 0;
            padding: 20px;
        }
        .container {
            max-width: 600px;
            margin: 0 auto;
            background-color: #ffffff;
            border-radius: 12px;
            padding: 40px;
            box-shadow: 0 4px 6px rgba(0, 0, 0, 0.1);
        }
        .header {
            text-align: center;
            margin-bottom: 30px;
        }
        .logo {
            font-family: "Baloo 2", Arial, sans-serif;
            font-size: 32px;
            font-weight: 700;
            color: #FFD700;
            margin-bottom: 10px;
        }
        .button {
            display: inline-block;
            padding: 14px 28px;
            background-color: #FFD700;
            color: #212121;
            text-decoration: none;
            border-radius: 12px;
            font-weight: 600;
            margin: 20px 0;
            text-align: center;
        }
        .button:hover {
            background-color: #FFC700;
        }
        .footer {
            margin-top: 30px;
            padding-top: 20px;
            border-top: 1px solid #e5e7eb;
            text-align: center;
            font-size: 12px;
            color: #6b7280;
        }
        .warning {
            background-color: #fff3cd;
            border-left: 4px solid #FF6B35;
            padding: 15px;
            margin: 20px 0;
            border-radius: 8px;
        }
    </style>
</head>
<body>
    <div class="container">
        <div class="header">
            <div class="logo">🐾 INWOOF</div>
        </div>
        
        <h1 style="color: #212121; font-family: \'Baloo 2\', Arial, sans-serif;">Bonjour ' . htmlspecialchars($userName) . ' !</h1>
        
        <p>Vous avez demandé à réinitialiser votre mot de passe sur INWOOF.</p>
        
        <p>Cliquez sur le bouton ci-dessous pour créer un nouveau mot de passe :</p>
        
        <div style="text-align: center;">
            <a href="' . htmlspecialchars($resetUrl) . '" class="button">Réinitialiser mon mot de passe</a>
        </div>
        
        <p>Ou copiez-collez ce lien dans votre navigateur :</p>
        <p style="word-break: break-all; color: #6b7280; font-size: 12px;">' . htmlspecialchars($resetUrl) . '</p>
        
        <div class="warning">
            <strong>⚠️ Important :</strong> Ce lien est valide pendant 1 heure seulement. Si vous n\'avez pas demandé cette réinitialisation, ignorez cet email.
        </div>
        
        <p>Si vous n\'avez pas demandé cette réinitialisation, vous pouvez ignorer cet email en toute sécurité.</p>
        
        <div class="footer">
            <p>© ' . date('Y') . ' INWOOF - Rencontre pour chiens</p>
            <p>Cet email a été envoyé automatiquement, merci de ne pas y répondre.</p>
        </div>
    </div>
</body>
</html>';
    }

    /**
     * Template HTML pour l'email de vérification
     */
    private function getEmailVerificationTemplate($userName, $verifyUrl) {
        return '
<!DOCTYPE html>
<html lang="fr">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Vérification de compte - INWOOF</title>
    <style>
        body {
            font-family: "Nunito", Arial, sans-serif;
            line-height: 1.6;
            color: #212121;
            background-color: #E0F7FA;
            margin: 0;
            padding: 20px;
        }
        .container {
            max-width: 600px;
            margin: 0 auto;
            background-color: #ffffff;
            border-radius: 12px;
            padding: 40px;
            box-shadow: 0 4px 6px rgba(0, 0, 0, 0.1);
        }
        .header {
            text-align: center;
            margin-bottom: 30px;
        }
        .logo {
            font-family: "Baloo 2", Arial, sans-serif;
            font-size: 32px;
            font-weight: 700;
            color: #FFD700;
            margin-bottom: 10px;
        }
        .button {
            display: inline-block;
            padding: 14px 28px;
            background-color: #FFD700;
            color: #212121;
            text-decoration: none;
            border-radius: 12px;
            font-weight: 600;
            margin: 20px 0;
            text-align: center;
        }
        .button:hover {
            background-color: #FFC700;
        }
        .footer {
            margin-top: 30px;
            padding-top: 20px;
            border-top: 1px solid #e5e7eb;
            text-align: center;
            font-size: 12px;
            color: #6b7280;
        }
        .warning {
            background-color: #fff3cd;
            border-left: 4px solid #FF6B35;
            padding: 15px;
            margin: 20px 0;
            border-radius: 8px;
        }
    </style>
</head>
<body>
    <div class="container">
        <div class="header">
            <div class="logo">🐾 INWOOF</div>
        </div>
        
        <h1 style="color: #212121; font-family: \'Baloo 2\', Arial, sans-serif;">Bonjour ' . htmlspecialchars($userName) . ' !</h1>
        
        <p>Merci de vérifier votre compte INWOOF pour sécuriser votre accès.</p>
        
        <p>Cliquez sur le bouton ci-dessous pour confirmer votre email :</p>
        
        <div style="text-align: center;">
            <a href="' . htmlspecialchars($verifyUrl) . '" class="button">Vérifier mon compte</a>
        </div>
        
        <p>Ou copiez-collez ce lien dans votre navigateur :</p>
        <p style="word-break: break-all; color: #6b7280; font-size: 12px;">' . htmlspecialchars($verifyUrl) . '</p>
        
        <div class="warning">
            <strong>⚠️ Important :</strong> Ce lien est valide pendant 24 heures. Si vous n\'avez pas demandé cette vérification, ignorez cet email.
        </div>
        
        <p>Si vous n\'avez pas demandé cette vérification, vous pouvez ignorer cet email en toute sécurité.</p>
        
        <div class="footer">
            <p>© ' . date('Y') . ' INWOOF - Rencontre pour chiens</p>
            <p>Cet email a été envoyé automatiquement, merci de ne pas y répondre.</p>
        </div>
    </div>
</body>
</html>';
    }
}

