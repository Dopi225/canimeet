import React from 'react'

export const FirstMatchToast = () => (
  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
    <div style={{ fontSize: '1.1rem', fontWeight: 600 }}>
      🎉 Félicitations ! Votre premier match !
    </div>
    <div style={{ fontSize: '0.9rem', opacity: 0.9 }}>
      Vous pouvez maintenant discuter et organiser une rencontre
    </div>
  </div>
)