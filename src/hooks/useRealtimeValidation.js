import { useState, useCallback } from 'react'

/**
 * Hook pour validation en temps réel - AUDIT 2025
 * Fournit validation et feedback immédiat pour les formulaires
 */
export function useRealtimeValidation(rules = {}) {
  const [errors, setErrors] = useState({})
  const [touched, setTouched] = useState({})

  /**
   * Valide un champ selon les règles définies
   */
  const validateField = useCallback((name, value) => {
    const fieldRules = rules[name]
    if (!fieldRules) return

    const fieldErrors = {}

    // Validation requise
    if (fieldRules.required && (!value || value.toString().trim() === '')) {
      fieldErrors[name] = fieldRules.requiredMessage || 'Ce champ est requis'
      setErrors(prev => ({ ...prev, ...fieldErrors }))
      return
    }

    // Si le champ est vide et non requis, supprimer l'erreur
    if (!value || value.toString().trim() === '') {
      setErrors(prev => {
        const newErrors = { ...prev }
        delete newErrors[name]
        return newErrors
      })
      return
    }

    // Validation email
    if (fieldRules.email && value) {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
      if (!emailRegex.test(value)) {
        fieldErrors[name] = fieldRules.emailMessage || 'Email invalide'
      }
    }

    // Validation longueur minimale
    if (fieldRules.minLength && value.length < fieldRules.minLength) {
      fieldErrors[name] = fieldRules.minLengthMessage || 
        `Minimum ${fieldRules.minLength} caractères requis`
    }

    // Validation longueur maximale
    if (fieldRules.maxLength && value.length > fieldRules.maxLength) {
      fieldErrors[name] = fieldRules.maxLengthMessage || 
        `Maximum ${fieldRules.maxLength} caractères autorisés`
    }

    // Validation pattern (regex)
    if (fieldRules.pattern && value) {
      const regex = new RegExp(fieldRules.pattern)
      if (!regex.test(value)) {
        fieldErrors[name] = fieldRules.patternMessage || 'Format invalide'
      }
    }

    // Validation personnalisée
    if (fieldRules.validate && typeof fieldRules.validate === 'function') {
      const customError = fieldRules.validate(value)
      if (customError) {
        fieldErrors[name] = customError
      }
    }

    // Mettre à jour les erreurs
    setErrors(prev => {
      if (fieldErrors[name]) {
        return { ...prev, ...fieldErrors }
      } else {
        const newErrors = { ...prev }
        delete newErrors[name]
        return newErrors
      }
    })
  }, [rules])

  /**
   * Gère le changement de valeur d'un champ avec validation
   */
  const handleChange = useCallback((name, value, validate = true) => {
    if (validate) {
      validateField(name, value)
    }
    setTouched(prev => ({ ...prev, [name]: true }))
  }, [validateField])

  /**
   * Marque un champ comme touché
   */
  const setFieldTouched = useCallback((name) => {
    setTouched(prev => ({ ...prev, [name]: true }))
  }, [])

  /**
   * Valide tous les champs
   */
  const validateAll = useCallback((formData) => {
    const allErrors = {}
    
    Object.keys(rules).forEach(name => {
      const value = formData[name]
      const fieldRules = rules[name]
      
      if (fieldRules.required && (!value || value.toString().trim() === '')) {
        allErrors[name] = fieldRules.requiredMessage || 'Ce champ est requis'
      } else if (value) {
        // Valider les autres règles
        validateField(name, value)
      }
    })

    setErrors(allErrors)
    setTouched(Object.keys(rules).reduce((acc, key) => ({ ...acc, [key]: true }), {}))
    
    return Object.keys(allErrors).length === 0
  }, [rules, validateField])

  /**
   * Réinitialise les erreurs et touched
   */
  const reset = useCallback(() => {
    setErrors({})
    setTouched({})
  }, [])

  return {
    errors,
    touched,
    validateField,
    handleChange,
    setFieldTouched,
    validateAll,
    reset,
    hasErrors: Object.keys(errors).length > 0
  }
}

