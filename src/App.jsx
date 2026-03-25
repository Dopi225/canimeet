import { Suspense, lazy, useEffect } from 'react'
import { Routes, Route, Navigate } from 'react-router-dom'
import { useAuthStore } from './store/authStore'
import Layout from './components/Layout/Layout'
import RequireSetup from './components/guards/RequireSetup'
import ErrorBoundary from './components/ErrorBoundary/ErrorBoundary'
import ScrollToTop from './components/ScrollToTop/ScrollToTop'
import CookieConsentBanner from './components/CookieConsentBanner/CookieConsentBanner'
import { prefetchCriticalRoutes, prefetchOnIdle } from './lib/routePrefetch'
import './App.scss'

// Lazy loading des pages pour optimiser le code splitting
const Login = lazy(() => import('./pages/Auth/Login'))
const Register = lazy(() => import('./pages/Auth/Register'))
const ForgotPassword = lazy(() => import('./pages/Auth/ForgotPassword'))
const ResetPassword = lazy(() => import('./pages/Auth/ResetPassword'))
const VerifyEmail = lazy(() => import('./pages/Auth/VerifyEmail'))
// const Home = lazy(() => import('./pages/Home/Home'))
const Landing = lazy(() => import('./pages/Landing/Landing'))
const Profile = lazy(() => import('./pages/Profile/Profile'))
const Pets = lazy(() => import('./pages/Pets/Pets'))
const PetDetail = lazy(() => import('./pages/Pets/PetDetail'))
const PetForm = lazy(() => import('./pages/Pets/PetForm'))
const PetPreferences = lazy(() => import('./pages/Pets/PetPreferences'))
const PetHeatPeriod = lazy(() => import('./pages/Pets/PetHeatPeriod'))
const NearMeHub = lazy(() => import('./pages/NearMe/NearMeHub'))
const MeHub = lazy(() => import('./pages/Me/MeHub'))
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
const ActivityShareLanding = lazy(() => import('./pages/Activities/ActivityShareLanding'))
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
const NotificationsDebug = lazy(() => import('./pages/Debug/NotificationsDebug'))

// Composant de chargement (fond app pour éviter flash blanc, spinner INWOOF)
const LoadingFallback = () => (
  <div
    className="app-loading-fallback"
    style={{
      display: 'flex',
      justifyContent: 'center',
      alignItems: 'center',
      minHeight: '100dvh',
      flexDirection: 'column',
      gap: '1rem',
      background: 'linear-gradient(180deg, #FFF3F0 0%, #FAFAF9 100%)',
      color: '#666',
    }}
  >
    <div
      className="app-loading-spinner"
      style={{
        width: '40px',
        height: '40px',
        border: '3px solid rgba(228, 106, 78, 0.2)',
        borderTopColor: '#E46A4E',
        borderRadius: '50%',
        animation: 'app-spin 0.8s linear infinite',
      }}
    />
    <p style={{ margin: 0, fontSize: '0.9rem' }}>Chargement...</p>
    <style>{`
      @keyframes app-spin {
        to { transform: rotate(360deg); }
      }
    `}</style>
  </div>
)

function App() {
  const { isAuthenticated } = useAuthStore()

  // Sync stores (auth + activePet) avec React Query : géré dans main.jsx via <StoreSync />

  useEffect(() => {
    prefetchOnIdle(() => prefetchCriticalRoutes(isAuthenticated))
  }, [isAuthenticated])

  return (
    <ErrorBoundary>
      <ScrollToTop />
      <Suspense fallback={<LoadingFallback />}>
        <main id="app-main" role="main">
          <Routes>
        <Route path="/" element={!isAuthenticated ? <Landing /> : <Navigate to="/near-me" replace />} />
        <Route path="/login" element={!isAuthenticated ? <Login /> : <Navigate to="/near-me" replace />} />
        <Route path="/register" element={!isAuthenticated ? <Register /> : <Navigate to="/near-me" replace />} />
        <Route path="/forgot-password" element={!isAuthenticated ? <ForgotPassword /> : <Navigate to="/near-me" replace />} />
        <Route path="/reset-password" element={!isAuthenticated ? <ResetPassword /> : <Navigate to="/near-me" replace />} />
        <Route path="/verify-email" element={!isAuthenticated ? <VerifyEmail /> : <Navigate to="/near-me" replace />} />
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
        <Route path="/a/:id" element={<ActivityShareLanding />} />

        <Route element={isAuthenticated ? <Layout /> : <Navigate to="/" replace />}>
          {/* <Route path="/home" element={<Home />} /> */}
          <Route path="/near-me" element={<NearMeHub />} />
          <Route path="/me" element={<MeHub />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/pets" element={<Pets />} />
          <Route path="/pets/new" element={<PetForm />} />
          <Route path="/pets/:id" element={<PetDetail />} />
          <Route path="/pets/:id/edit" element={<PetForm />} />
          <Route path="/pets/:id/preferences" element={<PetPreferences />} />
          <Route path="/pets/:id/heat-period" element={<PetHeatPeriod />} />
          <Route element={<RequireSetup />}>
            <Route path="/matching" element={<Matching />} />
            <Route path="/matches" element={<Matches />} />
            <Route path="/likes" element={<Likes />} />
            <Route path="/chat" element={<Chat />} />
            <Route path="/chat/:id" element={<ChatConversation />} />
            <Route path="/activities" element={<Activities />} />
            <Route path="/activities/new" element={<ActivityForm />} />
            <Route path="/activities/:id" element={<ActivityDetail />} />
            <Route path="/activities/:id/edit" element={<ActivityForm />} />
            <Route path="/premium/likes" element={<PremiumLikes />} />
            <Route path="/premium/filters" element={<PremiumFilters />} />
            <Route path="/premium/stats" element={<PremiumStats />} />
            <Route path="/premium/rewind" element={<PremiumRewind />} />
          </Route>
          <Route path="/settings" element={<Settings />} />
          {import.meta.env.DEV && (
            <Route path="/debug/notifications" element={<NotificationsDebug />} />
          )}
          <Route path="/location" element={<Location />} />
          <Route path="/subscription" element={<Subscription />} />
          <Route path="/subscription/success" element={<SubscriptionSuccess />} />
          <Route path="/subscription/cancel" element={<SubscriptionCancel />} />
          <Route path="/feedback" element={<Feedback />} />
          <Route path="/admin" element={<Admin />} />
        </Route>

        <Route path="*" element={<Navigate to={isAuthenticated ? '/near-me' : '/'} replace />} />
          </Routes>
          <CookieConsentBanner />
        </main>
      </Suspense>
    </ErrorBoundary>
  )
}

export default App
