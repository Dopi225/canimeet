import { useState } from 'react'
import { Link } from 'react-router-dom'
import './HelpPages.scss'

export default function SubscriptionFAQ() {
  const [openItems, setOpenItems] = useState(new Set())

  const toggleItem = (index) => {
    setOpenItems(prev => {
      const newSet = new Set(prev)
      if (newSet.has(index)) {
        newSet.delete(index)
      } else {
        newSet.add(index)
      }
      return newSet
    })
  }

  const faqs = [
    {
      question: "Quelle est la différence entre le plan Gratuit et Premium ?",
      answer: (
        <>
          <p>Le plan <strong>Gratuit</strong> vous permet d'utiliser CaniMeet avec des limitations :</p>
          <ul>
            <li>10 swipes et 10 likes par jour</li>
            <li>Jusqu’à 2 animaux avec 3 photos chacun</li>
            <li>Rayon de recherche conseillé de 30 km</li>
            <li>1 activité par mois</li>
            <li>Vous ne pouvez pas voir qui vous a liké</li>
          </ul>
          <p>Le plan <strong>Premium</strong> (€4.99/mois) offre :</p>
          <ul>
            <li>Swipes et likes illimités</li>
            <li>Voir qui vous a liké</li>
            <li>Filtres avancés</li>
            <li>Jusqu'à 4 animaux avec 10 photos chacun</li>
            <li>Rayon jusqu'à 200 km</li>
            <li>5 activités par mois</li>
            <li>Statistiques détaillées</li>
          </ul>
        </>
      )
    },
    {
      question: "Comment fonctionne l'essai gratuit de 7 jours ?",
      answer: (
        <>
          <p>L'essai gratuit de 7 jours vous permet de tester toutes les fonctionnalités Premium sans engagement.</p>
          <ul>
            <li>✅ Aucune carte bancaire requise pour commencer</li>
            <li>✅ Accès complet à toutes les fonctionnalités Premium</li>
            <li>✅ Vous pouvez annuler à tout moment pendant les 7 jours</li>
            <li>✅ Aucun frais si vous annulez avant la fin de l'essai</li>
          </ul>
          <p>Si vous ne cancellez pas, votre abonnement Premium commencera automatiquement après les 7 jours d'essai.</p>
        </>
      )
    },
    {
      question: "Puis-je annuler mon abonnement à tout moment ?",
      answer: (
        <>
          <p>Oui, vous pouvez annuler votre abonnement à tout moment, sans frais supplémentaires.</p>
          <ol>
            <li>Rendez-vous sur la page <Link to="/subscription">Abonnement</Link></li>
            <li>Cliquez sur "Gérer mon abonnement"</li>
            <li>Cliquez sur "Annuler l'abonnement"</li>
          </ol>
          <p><strong>Important :</strong> L'annulation prend effet à la fin de la période payée. Vous conservez l'accès Premium jusqu'à cette date.</p>
        </>
      )
    },
    {
      question: "Que se passe-t-il si je dépasse ma limite de swipes/likes ?",
      answer: (
        <>
          <p>Si vous êtes en plan Gratuit et que vous atteignez votre limite quotidienne :</p>
          <ul>
            <li>Un message vous informera que vous avez atteint votre limite</li>
            <li>Vous pourrez continuer à utiliser l'application demain (les limites se réinitialisent à minuit)</li>
            <li>Une option vous sera proposée pour passer Premium et continuer immédiatement</li>
          </ul>
          <p>Avec Premium, vous avez des swipes et likes <strong>illimités</strong>.</p>
        </>
      )
    },
    {
      question: "Comment puis-je voir qui m'a liké ?",
      answer: (
        <>
          <p>Cette fonctionnalité est réservée aux abonnés Premium.</p>
          <p>Si vous êtes Premium :</p>
          <ol>
            <li>Rendez-vous sur la page <Link to="/premium/likes">Qui m'a liké</Link></li>
            <li>Vous verrez tous les profils qui vous ont liké</li>
            <li>Vous pourrez liker en retour pour créer un match</li>
          </ol>
          <p>Si vous êtes en plan Gratuit, vous verrez un aperçu flouté de cette fonctionnalité avec une option pour passer Premium.</p>
        </>
      )
    },
    {
      question: "Puis-je changer de plan (Gratuit → Premium) ?",
      answer: (
        <>
          <p>Oui, vous pouvez changer de plan à tout moment :</p>
          <ul>
            <li><strong>Gratuit → Premium :</strong> Accès immédiat, paiement mensuel ou annuel</li>
            <li><strong>Premium → Gratuit :</strong> Annulation, accès jusqu'à la fin de la période payée</li>
          </ul>
          <p>Les changements de plan prennent effet immédiatement. Un ajustement sera effectué sur votre facture pour refléter le temps restant sur votre ancien plan.</p>
        </>
      )
    },
    {
      question: "Comment fonctionne le paiement ?",
      answer: (
        <>
          <p>Le paiement est géré par <strong>Stripe</strong>, un leader mondial du paiement en ligne sécurisé.</p>
          <ul>
            <li>✅ Aucune donnée bancaire n'est stockée sur nos serveurs</li>
            <li>✅ Paiement sécurisé conforme PCI-DSS</li>
            <li>✅ Support des cartes bancaires principales</li>
            <li>✅ Facturation automatique mensuelle ou annuelle</li>
          </ul>
          <p>Pour plus d'informations sur les paiements, consultez notre <Link to="/help/payment-help">page d'aide aux paiements</Link>.</p>
        </>
      )
    },
    {
      question: "Puis-je obtenir un remboursement ?",
      answer: (
        <>
          <p>Oui, conformément à la législation européenne, vous disposez d'un <strong>droit de rétractation de 14 jours</strong> à compter de la souscription.</p>
          <p>Pour demander un remboursement :</p>
          <ol>
            <li>Contactez-nous via la page <Link to="/contact">Contact</Link></li>
            <li>Ou utilisez la fonctionnalité Feedback dans l'application</li>
            <li>Indiquez votre demande de remboursement</li>
          </ol>
          <p>Le remboursement sera effectué dans un délai de 14 jours sur votre moyen de paiement d'origine.</p>
        </>
      )
    },
    {
      question: "Que se passe-t-il si mon paiement échoue ?",
      answer: (
        <>
          <p>Si votre paiement échoue :</p>
          <ul>
            <li>Vous recevrez une notification par email</li>
            <li>Votre abonnement Premium restera actif pendant 3 jours</li>
            <li>Stripe tentera automatiquement de réessayer le paiement</li>
            <li>Si le paiement échoue après plusieurs tentatives, votre compte repassera en mode Gratuit</li>
          </ul>
          <p>Pour éviter cela, vérifiez que votre carte bancaire est valide et dispose de fonds suffisants.</p>
        </>
      )
    },
    {
      question: "Les prix incluent-ils la TVA ?",
      answer: (
        <>
          <p>Oui, tous les prix affichés sont <strong>TTC (Toutes Taxes Comprises)</strong>.</p>
          <p>La TVA est incluse dans le prix affiché et sera détaillée sur votre facture.</p>
        </>
      )
    }
  ]

  return (
    <div className="help-page">
      <div className="container">
        <h1>FAQ - Abonnements</h1>
        <p className="page-subtitle">
          Questions fréquentes sur les abonnements CaniMeet
        </p>

        <div className="help-content">
          <div className="faq-container">
            {faqs.map((faq, index) => (
              <div key={index} className={`faq-item ${openItems.has(index) ? 'open' : ''}`}>
                <button
                  className="faq-question"
                  onClick={() => toggleItem(index)}
                  aria-expanded={openItems.has(index)}
                >
                  <span className="faq-icon">{openItems.has(index) ? '−' : '+'}</span>
                  <span className="faq-text">{faq.question}</span>
                </button>
                {openItems.has(index) && (
                  <div className="faq-answer">
                    {faq.answer}
                  </div>
                )}
              </div>
            ))}
          </div>

          <section className="help-section help-section-contact">
            <h2>❓ Une autre question ?</h2>
            <p>Si vous ne trouvez pas la réponse à votre question :</p>
            <ul>
              <li>📧 Contactez-nous via <Link to="/contact">Contact</Link></li>
              <li>💬 Utilisez la fonctionnalité Feedback dans l'application</li>
              <li>📖 Consultez notre <Link to="/help/subscription-guide">Guide des Abonnements</Link></li>
            </ul>
          </section>
        </div>
      </div>
    </div>
  )
}

