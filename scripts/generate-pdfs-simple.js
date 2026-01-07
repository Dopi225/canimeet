// Script simple pour générer les PDFs
// Utilise markdown-pdf si installé, sinon donne des instructions

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const filesToConvert = [
  {
    input: path.join(__dirname, '..', 'DOCUMENTATION_SYNTHESE_COMPLETE.md'),
    output: 'DOCUMENTATION_SYNTHESE_COMPLETE.pdf',
    title: 'Documentation Synthèse Complète'
  },
  {
    input: path.join(__dirname, '..', 'GUIDE_DEPLOIEMENT_HOSTINGER_FTP.md'),
    output: 'GUIDE_DEPLOIEMENT_HOSTINGER_FTP.pdf',
    title: 'Guide Déploiement Hostinger FTP'
  }
];

console.log('📄 Génération des PDFs...\n');

// Vérifier si markdown-pdf est disponible
try {
  const markdownpdf = await import('markdown-pdf');
  
  for (const file of filesToConvert) {
    if (fs.existsSync(file.input)) {
      console.log(`Génération de ${file.output}...`);
      
      markdownpdf.default()
        .from(file.input)
        .to(path.join(__dirname, '..', file.output), () => {
          console.log(`✅ ${file.output} généré`);
        });
    } else {
      console.log(`⚠️  Fichier non trouvé: ${file.input}`);
    }
  }
} catch (error) {
  console.log('❌ markdown-pdf non installé.\n');
  console.log('📋 Instructions pour générer les PDFs :\n');
  console.log('MÉTHODE 1 : Service en ligne (Recommandé)\n');
  console.log('1. Aller sur https://www.markdowntopdf.com/');
  console.log('2. Pour chaque fichier :');
  filesToConvert.forEach(file => {
    console.log(`   - Ouvrir ${file.input}`);
    console.log(`   - Copier le contenu');
    console.log(`   - Coller sur le site');
    console.log(`   - Télécharger comme ${file.output}\n`);
  });
  
  console.log('MÉTHODE 2 : Installer markdown-pdf\n');
  console.log('npm install -g markdown-pdf');
  console.log('Puis relancer ce script.\n');
  
  console.log('MÉTHODE 3 : VS Code Extension\n');
  console.log('1. Installer l\'extension "Markdown PDF"');
  console.log('2. Ouvrir le fichier .md');
  console.log('3. Clic droit → "Markdown PDF: Export (pdf)"\n');
}

