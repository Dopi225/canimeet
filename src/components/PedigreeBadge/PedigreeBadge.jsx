export default function PedigreeBadge({ isPedigree }) {
  if (!isPedigree) return null;

  return (
    <span className="pedigree-badge" title="Animal avec pedigree">
      🏆 Pedigree
    </span>
  );
}

