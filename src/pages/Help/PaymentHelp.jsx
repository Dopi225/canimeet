import { Link } from 'react-router-dom'
import './HelpPages.scss'

export default function PaymentHelp() {
  return (
    <div className="help-page">
      <div className="container">
        <h1>Aide aux Paiements</h1>
        <p className="page-subtitle">
          Tout ce que vous devez savoir sur les paiements CaniMeet
        </p>

        <div className="help-content">
          <section className="help-section">
            <h2>💳 Méthodes de Paiement</h2>
            <p>Nous acceptons les méthodes de paiement suivantes :</p>
            <ul>
              <li>✅ Cartes bancaires (Visa, Mastercard, American Express)</li>
              <li>✅ Cartes de débit</li>
              <li>✅ Paiements via Stripe (sécurisé)</li>
            </ul>
            <p className="help-note">
              <strong>Note :</strong> Nous n'acceptons pas encore les paiements par PayPal ou virement bancaire direct.
            </p>
          </section>

          <section className="help-section">
            <h2>🔒 Sécurité des Paiements</h2>
            <p>Vos paiements sont 100% sécurisés :</p>
            <ul>
              <li>✅ <strong>Stripe</strong> : Notre partenaire de paiement est certifié PCI-DSS niveau 1 (le plus haut niveau de sécurité)</li>
              <li>✅ <strong>Aucune donnée bancaire stockée</strong> : Vos informations de carte ne sont jamais stockées sur nos serveurs</li>
              <li>✅ <strong>Chiffrement SSL</strong> : Toutes les communications sont chiffrées</li>
              <li>✅ <strong>3D Secure</strong> : Protection supplémentaire pour les paiements en ligne</li>
            </ul>
          </section>

          <section className="help-section">
            <h2>❌ Problèmes de Paiement</h2>
            
            <div className="help-troubleshooting">
              <div className="troubleshooting-item">
                <h4>Mon paiement a été refusé</h4>
                <p><strong>Causes possibles :</strong></p>
                <ul>
                  <li>Fonds insuffisants sur votre compte</li>
                  <li>Carte expirée ou invalide</li>
                  <li>Limite de crédit atteinte</li>
                  <li>Blocage par votre banque (sécurité)</li>
                </ul>
                <p><strong>Solutions :</strong></p>
                <ol>
                  <li>Vérifiez que votre carte est valide et dispose de fonds suffisants</li>
                  <li>Contactez votre banque pour vérifier qu'il n'y a pas de blocage</li>
                  <li>Essayez avec une autre carte bancaire</li>
                  <li>Contactez-nous si le problème persiste</li>
                </ol>
              </div>

              <div className="troubleshooting-item">
                <h4>Je n'ai pas reçu de confirmation de paiement</h4>
                <p>Si vous n'avez pas reçu d'email de confirmation :</p>
                <ol>
                  <li>Vérifiez votre dossier spam/courrier indésirable</li>
                  <li>Vérifiez que l'email utilisé est correct</li>
                  <li>Attendez quelques minutes (l'email peut prendre jusqu'à 5 minutes)</li>
                  <li>Vérifiez votre statut d'abonnement sur la page <Link to="/subscription">Abonnement</Link></li>
                  <li>Contactez-nous si le problème persiste</li>
                </ol>
              </div>

              <div className="troubleshooting-item">
                <h4>Mon abonnement n'a pas été activé</h4>
                <p>Si votre paiement a été accepté mais que votre abonnement n'est pas actif :</p>
                <ol>
                  <li>Attendez quelques minutes (l'activation peut prendre jusqu'à 5 minutes)</li>
                  <li>Rafraîchissez la page <Link to="/subscription">Abonnement</Link></li>
                  <li>Déconnectez-vous et reconnectez-vous</li>
                  <li>Vérifiez votre email pour une confirmation</li>
                  <li>Contactez-nous avec votre numéro de transaction Stripe</li>
                </ol>
              </div>

              <div className="troubleshooting-item">
                <h4>J'ai été facturé deux fois</h4>
                <p>Si vous avez été facturé en double :</p>
                <ol>
                  <li>Vérifiez vos relevés bancaires pour confirmer</li>
                  <li>Contactez-nous immédiatement avec les détails des transactions</li>
                  <li>Nous procéderons à un remboursement immédiat du doublon</li>
                </ol>
                <p className="help-note">
                  <strong>Note :</strong> Cela arrive rarement, mais nous le résolvons toujours rapidement.
                </p>
              </div>
            </div>
          </section>

          <section className="help-section">
            <h2>💰 Facturation</h2>
            
            <div className="help-info-box">
              <h4>Facturation Mensuelle</h4>
              <p>Si vous choisissez le plan mensuel :</p>
              <ul>
                <li>Vous serez facturé chaque mois à la même date</li>
                <li>Vous recevrez une facture par email à chaque paiement</li>
                <li>Vous pouvez annuler à tout moment (pas de frais)</li>
              </ul>
            </div>

            <div className="help-info-box">
              <h4>Facturation Annuelle</h4>
              <p>Si vous choisissez le plan annuel :</p>
              <ul>
                <li>Vous serez facturé une fois par an</li>
                <li>Vous économisez 2 mois par rapport au plan mensuel</li>
                <li>Vous recevrez une facture par email</li>
                <li>Vous pouvez annuler à tout moment (remboursement au prorata)</li>
              </ul>
            </div>

            <div className="help-info-box">
              <h4>Accès aux Factures</h4>
              <p>Vous pouvez accéder à toutes vos factures :</p>
              <ul>
                <li>Dans votre email (reçu à chaque paiement)</li>
                <li>Sur votre tableau de bord Stripe (lien dans l'email)</li>
                <li>En nous contactant si vous avez besoin d'une copie</li>
              </ul>
            </div>
          </section>

          <section className="help-section">
            <h2>🔄 Remboursements</h2>
            <p>Conformément à la législation européenne, vous disposez d'un <strong>droit de rétractation de 14 jours</strong>.</p>
            
            <div className="help-info-box">
              <h4>Comment demander un remboursement ?</h4>
              <ol>
                <li>Contactez-nous via la page <Link to="/contact">Contact</Link></li>
                <li>Ou utilisez la fonctionnalité Feedback dans l'application</li>
                <li>Indiquez votre demande de remboursement et la raison</li>
                <li>Nous traiterons votre demande dans les 48 heures</li>
              </ol>
            </div>

            <div className="help-info-box">
              <h4>Délai de Remboursement</h4>
              <p>Le remboursement sera effectué dans un délai de <strong>14 jours</strong> sur votre moyen de paiement d'origine.</p>
            </div>
          </section>

          <section className="help-section">
            <h2>📞 Besoin d'Aide Supplémentaire ?</h2>
            <p>Si vous avez d'autres questions sur les paiements :</p>
            <ul>
              <li>📧 Contactez-nous via <Link to="/contact">Contact</Link></li>
              <li>💬 Utilisez la fonctionnalité Feedback dans l'application</li>
              <li>📖 Consultez notre <Link to="/help/subscription-faq">FAQ</Link></li>
              <li>📋 Consultez notre <Link to="/help/subscription-guide">Guide des Abonnements</Link></li>
            </ul>
          </section>
        </div>
      </div>
    </div>
  )
}

