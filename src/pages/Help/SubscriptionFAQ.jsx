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
          <p>Le plan <strong>Gratuit</strong> vous permet d'utiliser INWOOF avec des limitations :</p>
          <ul>
            <li>10 swipes et 10 likes par jour</li>
            <li>Jusqu’à 2 animaux avec 3 photos chacun</li>
            <li>Découverte standard des profils (tri optimisé)</li>
            <li>1 activité par mois</li>
            <li>Vous ne pouvez pas voir qui vous a liké</li>
          </ul>
          <p>Le plan <strong>Premium</strong> (€4.99/mois) offre :</p>
          <ul>
            <li>Swipes et likes illimités</li>
            <li>Voir qui vous a liké</li>
            <li>Filtres avancés</li>
            <li>Jusqu'à 4 animaux avec 10 photos chacun</li>
            <li>Meilleure pertinence et contrôle des préférences</li>
            <li>5 activités par mois</li>
            <li>3 rewinds par jour (revoir un profil passé)</li>
            <li>Statistiques détaillées</li>
          </ul>
        </>
      )
    },
    {
      question: "Y a-t-il un essai gratuit ?",
      answer: (
        <>
          <p>
            Selon l’offre et la configuration de paiement en cours, un essai gratuit peut être proposé avant l’activation de la
            facturation.
          </p>
          <p>
            Les modalités exactes (durée, conditions, activation) dépendent de l’offre affichée et du parcours de paiement au moment
            de la souscription.
          </p>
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
          <p>
            <strong>Important :</strong> l’annulation marque l’abonnement comme annulé dans l’application. Le statut affiché dépend ensuite des
            informations reçues côté paiement (si activé).
          </p>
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
            <li><strong>Premium → Gratuit :</strong> Annulation depuis l’écran Abonnement</li>
          </ul>
          <p>Les modalités exactes (durée, renouvellement, facturation) dépendent de l’offre et de la configuration de paiement au moment de la souscription.</p>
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
            <li>Stripe peut tenter automatiquement de réessayer le paiement, selon la configuration de l’abonnement</li>
            <li>Le statut de votre abonnement dans l’application dépend des informations reçues via Stripe (webhook)</li>
            <li>En cas d’interruption de paiement, l’accès Premium peut ne plus être considéré actif</li>
          </ul>
          <p>En cas de doute, vérifiez votre moyen de paiement côté Stripe et contactez le support via la page Contact.</p>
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
          Questions fréquentes sur les abonnements INWOOF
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

