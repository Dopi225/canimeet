import React from 'react'

export const FirstMatchToast = () => (
  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
    <div style={{ fontSize: '1.1rem', fontWeight: 600 }}>
      🎉 Félicitations ! Ton premier intérêt mutuel !
    </div>
    <div style={{ fontSize: '0.9rem', opacity: 0.9 }}>
      Tu peux maintenant échanger et organiser une rencontre
    </div>
  </div>
)