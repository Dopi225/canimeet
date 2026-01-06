import { Suspense, lazy } from 'react'
import { Routes, Route, Navigate } from 'react-router-dom'
import { useAuthStore } from './store/authStore'
import { useSyncStores } from './hooks/useSyncStores'
import Layout from './components/Layout/Layout'
import ErrorBoundary from './components/ErrorBoundary/ErrorBoundary'
import ScrollToTop from './components/ScrollToTop/ScrollToTop'
import './App.scss'

// Lazy loading des pages pour optimiser le code splitting
const Login = lazy(() => import('./pages/Auth/Login'))
const Register = lazy(() => import('./pages/Auth/Register'))
const ForgotPassword = lazy(() => import('./pages/Auth/ForgotPassword'))
const ResetPassword = lazy(() => import('./pages/Auth/ResetPassword'))
const Home = lazy(() => import('./pages/Home/Home'))
const Landing = lazy(() => import('./pages/Landing/Landing'))
const Profile = lazy(() => import('./pages/Profile/Profile'))
const Pets = lazy(() => import('./pages/Pets/Pets'))
const PetDetail = lazy(() => import('./pages/Pets/PetDetail'))
const PetForm = lazy(() => import('./pages/Pets/PetForm'))
const PetPreferences = lazy(() => import('./pages/Pets/PetPreferences'))
const PetHeatPeriod = lazy(() => import('./pages/Pets/PetHeatPeriod'))
const Matching = lazy(() => import('./pages/Matching/Matching'))
const Matches = lazy(() => import('./pages/Matches/Matches'))
const Likes = lazy(() => import('./pages/Likes/Likes'))
const Chat = lazy(() => import('./pages/Chat/Chat'))
const ChatConversation = lazy(() => import('./pages/Chat/ChatConversation'))
const Settings = lazy(() => import('./pages/Settings/Settings'))
const Location = lazy(() => import('./pages/Location/Location'))
const Activities = lazy(() => import('./pages/Activities/Activities'))
const ActivityForm = lazy(() => import('./pages/Activities/ActivityForm'))
const ActivityDetail = lazy(() => import('./pages/Activities/ActivityDetail'))
const WalkHistory = lazy(() => import('./pages/WalkHistory/WalkHistory'))
const WalkStats = lazy(() => import('./pages/WalkStats/WalkStats'))
const LiveMap = lazy(() => import('./pages/LiveMap/LiveMap'))
const StartWalk = lazy(() => import('./pages/StartWalk/StartWalk'))
const Admin = lazy(() => import('./pages/Admin/Admin'))
const Onboarding = lazy(() => import('./pages/Onboarding/Onboarding'))
const CGU = lazy(() => import('./pages/Legal/CGU'))
const Privacy = lazy(() => import('./pages/Legal/Privacy'))
const Mentions = lazy(() => import('./pages/Legal/Mentions'))
const Moderation = lazy(() => import('./pages/Legal/Moderation'))
const AnimalRules = lazy(() => import('./pages/Legal/AnimalRules'))
const Feedback = lazy(() => import('./pages/Feedback/Feedback'))
const About = lazy(() => import('./pages/About/About'))
const Contact = lazy(() => import('./pages/Contact/Contact'))
const Features = lazy(() => import('./pages/Features/Features'))
const Subscription = lazy(() => import('./pages/Subscription/Subscription'))
const SubscriptionSuccess = lazy(() => import('./pages/Subscription/SubscriptionSuccess'))
const SubscriptionCancel = lazy(() => import('./pages/Subscription/SubscriptionCancel'))
const Tarifs = lazy(() => import('./pages/Tarifs/Tarifs'))
const PremiumLikes = lazy(() => import('./pages/Premium/PremiumLikes'))
const PremiumFilters = lazy(() => import('./pages/Premium/PremiumFilters'))
const PremiumStats = lazy(() => import('./pages/Premium/PremiumStats'))
const PremiumRewind = lazy(() => import('./pages/Premium/PremiumRewind'))
const SubscriptionGuide = lazy(() => import('./pages/Help/SubscriptionGuide'))
const SubscriptionFAQ = lazy(() => import('./pages/Help/SubscriptionFAQ'))
const PaymentHelp = lazy(() => import('./pages/Help/PaymentHelp'))

// ✅ UX POLISH: Composant de chargement harmonisé avec le design system
const LoadingFallback = () => (
  <div style={{ 
    display: 'flex', 
    justifyContent: 'center', 
    alignItems: 'center', 
    minHeight: '100vh',
    flexDirection: 'column',
    gap: '1rem',
    background: 'linear-gradient(135deg, #F9FAFB 0%, #FFF7ED 50%, #FEF3C7 100%)',
    padding: '2rem'
  }}>
    <div style={{
      width: '48px',
      height: '48px',
      border: '4px solid rgba(255, 107, 53, 0.1)',
      borderTop: '4px solid #FF6B35',
      borderRadius: '50%',
      animation: 'spin 0.8s linear infinite'
    }} />
    <p style={{ 
      color: '#6B7280', 
      fontSize: '0.9375rem',
      fontWeight: 500,
      margin: 0
    }}>Chargement...</p>
    <style>{`
      @keyframes spin {
        0% { transform: rotate(0deg); }
        100% { transform: rotate(360deg); }
      }
    `}</style>
  </div>
)

function App() {
  const { isAuthenticated } = useAuthStore()
  
  // Synchroniser les stores avec React Query
  useSyncStores()

  return (
    <ErrorBoundary>
      <ScrollToTop />
      <Suspense fallback={<LoadingFallback />}>
        <Routes>
        <Route path="/" element={!isAuthenticated ? <Landing /> : <Navigate to="/live-map" replace />} />
        <Route path="/login" element={!isAuthenticated ? <Login /> : <Navigate to="/live-map" replace />} />
        <Route path="/register" element={!isAuthenticated ? <Register /> : <Navigate to="/live-map" replace />} />
        <Route path="/forgot-password" element={!isAuthenticated ? <ForgotPassword /> : <Navigate to="/live-map" replace />} />
        <Route path="/reset-password" element={!isAuthenticated ? <ResetPassword /> : <Navigate to="/live-map" replace />} />
        <Route path="/onboarding" element={isAuthenticated ? <Onboarding /> : <Navigate to="/login" replace />} />
        
        {/* Pages publiques - accessibles sans authentification */}
        <Route path="/about" element={<About />} />
        <Route path="/contact" element={<Contact />} />
        <Route path="/features" element={<Features />} />
        <Route path="/tarifs" element={<Tarifs />} />
        <Route path="/help/subscription-guide" element={<SubscriptionGuide />} />
        <Route path="/help/subscription-faq" element={<SubscriptionFAQ />} />
        <Route path="/help/payment-help" element={<PaymentHelp />} />
        <Route path="/legal/cgu" element={<CGU />} />
        <Route path="/legal/privacy" element={<Privacy />} />
        <Route path="/legal/mentions" element={<Mentions />} />
        <Route path="/legal/moderation" element={<Moderation />} />
        <Route path="/legal/animal-rules" element={<AnimalRules />} />

        <Route element={isAuthenticated ? <Layout /> : <Navigate to="/" replace />}>
          {/* 🗺️ CARTE VIVANTE : Page d'accueil principale après connexion */}
          <Route path="/live-map" element={<LiveMap />} />
          {/* 🏠 Home : Redirigée vers la carte (conservée pour compatibilité) */}
          <Route path="/home" element={<Navigate to="/live-map" replace />} />
          
          {/* Profil et animaux */}
          <Route path="/profile" element={<Profile />} />
          <Route path="/pets" element={<Pets />} />
          <Route path="/pets/new" element={<PetForm />} />
          <Route path="/pets/:id" element={<PetDetail />} />
          <Route path="/pets/:id/edit" element={<PetForm />} />
          <Route path="/pets/:id/preferences" element={<PetPreferences />} />
          <Route path="/pets/:id/heat-period" element={<PetHeatPeriod />} />
          
          {/* ❌ MATCHING : Caché - le matching se fait depuis la carte uniquement */}
          {/* <Route path="/matching" element={<Matching />} /> */}
          
          {/* Matches et chat (accessibles uniquement après match) */}
          <Route path="/matches" element={<Matches />} />
          {/* ❌ LIKES : Supprimé - les likes se font depuis la carte */}
          {/* <Route path="/likes" element={<Likes />} /> */}
          <Route path="/chat" element={<Chat />} />
          <Route path="/chat/:id" element={<ChatConversation />} />
          
          {/* Paramètres */}
          <Route path="/settings" element={<Settings />} />
          <Route path="/location" element={<Location />} />
          
          {/* Activités (secondaires, post-rencontre) */}
          <Route path="/activities" element={<Activities />} />
          <Route path="/activities/new" element={<ActivityForm />} />
          <Route path="/activities/:id" element={<ActivityDetail />} />
          <Route path="/activities/:id/edit" element={<ActivityForm />} />
          
          {/* Historique (secondaire) */}
          <Route path="/walk-history" element={<WalkHistory />} />
          <Route path="/walk-stats" element={<WalkStats />} />
          
          {/* Démarrage de balade (shortcut PWA) */}
          <Route path="/start-walk" element={<StartWalk />} />
          <Route path="/subscription" element={<Subscription />} />
          <Route path="/subscription/success" element={<SubscriptionSuccess />} />
          <Route path="/subscription/cancel" element={<SubscriptionCancel />} />
          <Route path="/premium/likes" element={<PremiumLikes />} />
          <Route path="/premium/filters" element={<PremiumFilters />} />
          <Route path="/premium/stats" element={<PremiumStats />} />
          <Route path="/premium/rewind" element={<PremiumRewind />} />
          <Route path="/feedback" element={<Feedback />} />
          <Route path="/admin" element={<Admin />} />
        </Route>

        <Route path="*" element={<Navigate to={isAuthenticated ? '/live-map' : '/'} replace />} />
        </Routes>
      </Suspense>
    </ErrorBoundary>
  )
}

export default App
