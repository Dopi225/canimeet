import { jsPDF } from 'jspdf';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Configuration PDF
const config = {
  orientation: 'portrait',
  unit: 'mm',
  format: 'a4',
  margin: 20,
  lineHeight: 7,
  titleSize: 18,
  subtitleSize: 14,
  normalSize: 11
};

// Fonction pour créer un PDF
function createPDF(title, content, filename) {
  const doc = new jsPDF(config);
  let yPosition = config.margin; 
  const pageHeight = 297;
  
  // Fonction pour vérifier si on doit ajouter une nouvelle page
  function checkPageBreak(spaceNeeded = 10) {
    if (yPosition + spaceNeeded > pageHeight - config.margin) {
      doc.addPage();
      yPosition = config.margin;
    }
  }
  
  // Fonction pour ajouter un titre
  function addTitle(text) {
    checkPageBreak(15);
    doc.setFontSize(config.titleSize);
    doc.setTextColor(255, 107, 53); // #FF6B35
    doc.setFont('helvetica', 'bold');
    doc.text(text, config.margin, yPosition, { align: 'left' });
    yPosition += 12;
  }
  
  // Fonction pour ajouter un sous-titre
  function addSubtitle(text) {
    checkPageBreak(10);
    doc.setFontSize(config.subtitleSize);
    doc.setTextColor(33, 33, 33); // #212121
    doc.setFont('helvetica', 'bold');
    doc.text(text, config.margin, yPosition, { align: 'left' });
    yPosition += 8;
  }
  
  // Fonction pour ajouter du texte
  function addText(text, indent = 0) {
    const lines = doc.splitTextToSize(text, 170 - indent);
    checkPageBreak(lines.length * config.lineHeight);
    doc.setFontSize(config.normalSize);
    doc.setTextColor(33, 33, 33);
    doc.setFont('helvetica', 'normal');
    doc.text(lines, config.margin + indent, yPosition, { align: 'left' });
    yPosition += lines.length * config.lineHeight + 3;
  }
  
  // Page de couverture
  doc.setFontSize(28);
  doc.setTextColor(255, 107, 53);
  doc.setFont('helvetica', 'bold');
  doc.text('CaniMeet', 105, 100, { align: 'center' });
  
  doc.setFontSize(20);
  doc.setTextColor(33, 33, 33);
  doc.setFont('helvetica', 'normal');
  doc.text(title, 105, 120, { align: 'center' });
  
  doc.setFontSize(12);
  doc.text('Document de référence', 105, 140, { align: 'center' });
  doc.text(`Date: ${new Date().toLocaleDateString('fr-FR')}`, 105, 150, { align: 'center' });
  
  doc.addPage();
  yPosition = config.margin;
  
  // Ajouter le contenu
  if (typeof content === 'string') {
    // Si c'est du texte brut, le parser
    const sections = content.split(/\n## |\n### /);
    sections.forEach(section => {
      if (section.trim()) {
        const lines = section.split('\n');
        const firstLine = lines[0].trim();
        if (firstLine.startsWith('#')) {
          addTitle(firstLine.replace(/^#+ /, ''));
          addText(lines.slice(1).join('\n'));
        } else {
          addText(section);
        }
      }
    });
  } else if (Array.isArray(content)) {
    // Si c'est un tableau de sections
    content.forEach(section => {
      if (section.title) addTitle(section.title);
      if (section.subtitle) addSubtitle(section.subtitle);
      if (section.text) addText(section.text);
    });
  }
  
  // Footer
  checkPageBreak(10);
  doc.setFontSize(10);
  doc.setFont('helvetica', 'italic');
  doc.setTextColor(100, 100, 100);
  doc.text(`Document généré le ${new Date().toLocaleDateString('fr-FR')}`, 105, yPosition, { align: 'center' });
  
  // Sauvegarder
  const outputPath = path.join(__dirname, '..', filename);
  doc.save(outputPath);
  console.log(`✅ PDF généré: ${filename}`);
}

// Générer tous les PDFs
async function generateAllPDFs() {
  console.log('📄 Génération des PDFs...\n');
  
  // 1. Spécifications Techniques
  createPDF(
    'Spécifications Techniques',
    [
      { title: '1. Vue d\'Ensemble', text: 'CaniMeet est une application web moderne de mise en relation pour propriétaires d\'animaux.' },
      { title: '2. Stack Technologique', subtitle: 'Frontend', text: 'React 19.2.0, Vite 7.2.4, TanStack Query 5.62.0' },
      { title: '3. Architecture', text: 'Architecture frontend/backend séparée avec API REST' },
      { title: '4. Base de Données', text: '50+ tables MySQL avec encodage UTF8MB4' },
      { title: '5. Sécurité', text: 'JWT, CSRF, Rate Limiting, Chiffrement AES-256-GCM' }
    ],
    'SPECIFICATIONS_TECHNIQUES_CANIMEET_2025.pdf'
  );
  
  // 2. Base de Données
  createPDF(
    'Schéma de Base de Données',
    [
      { title: 'Structure Complète', text: '50+ tables organisées en catégories' },
      { title: 'Tables Utilisateurs', text: 'users, user_settings, user_consents, device_sessions, refresh_tokens, password_reset_tokens, jwt_blacklist, user_warnings' },
      { title: 'Tables Animaux', text: 'pets, pet_images, pet_preferences, pet_views, heat_periods' },
      { title: 'Tables Matching', text: 'matches, likes, conversations, messages, notifications' },
      { title: 'Tables Activités', text: 'activities, activity_participants, walk_statuses, walk_history, walk_views, walk_streaks, walk_badges' },
      { title: 'Tables Production', text: 'support_tickets, faq, feature_flags, system_alerts, observability_events' }
    ],
    'SCHEMA_BASE_DONNEES_CANIMEET_2025.pdf'
  );
  
  // 3. Guide CI/CD
  createPDF(
    'Guide CI/CD Complet',
    [
      { title: 'Introduction', text: 'Guide complet pour comprendre et configurer le CI/CD' },
      { title: 'Architecture', text: 'Pipeline GitHub Actions avec lint, tests, build, déploiement' },
      { title: 'Configuration', text: 'Secrets GitHub, variables d\'environnement, étapes de déploiement' },
      { title: 'Monitoring', text: 'Health checks, métriques, alertes Slack/Email' },
      { title: 'Rollback', text: 'Procédures de rollback automatique et manuelle' }
    ],
    'GUIDE_CI_CD_CANIMEET_2025.pdf'
  );
  
  // 4. Documentation Complète
  createPDF(
    'Documentation Complète',
    [
      { title: 'CaniMeet', subtitle: 'Application de mise en relation pour propriétaires d\'animaux', text: 'Documentation complète du projet' },
      { title: 'Architecture', text: 'Structure du projet, stack technologique, déploiement' },
      { title: 'Fonctionnalités', text: 'Toutes les fonctionnalités implémentées' },
      { title: 'Base de Données', text: 'Structure complète avec 50+ tables' },
      { title: 'API', text: 'Endpoints principaux et documentation' }
    ],
    'DOCUMENTATION_COMPLETE_CANIMEET_2025.pdf'
  );
  
  console.log('\n✅ Tous les PDFs ont été générés avec succès !');
}

generateAllPDFs().catch(console.error);

