import { defineTheme } from '@astryxdesign/core/theme';
import { neutralTheme } from '@astryxdesign/theme-neutral';

export const portfolioTheme = defineTheme({
  name: 'daniel-portfolio',
  extends: neutralTheme,

  color: {
    accent: '#2556D8',
  },

  motion: {
    fast: 150,
    medium: 280,
    ratio: 0.75,
    easing: 'cubic-bezier(0.23, 1, 0.32, 1)',
  },

  tokens: {
    '--font-family-body': 'var(--portfolio-body), system-ui, sans-serif',
    '--font-family-code': 'var(--font-geist-mono), monospace',
    '--font-family-heading':
      'var(--portfolio-display), var(--portfolio-body), -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',

    '--color-accent': ['#2556D8', '#8DB7FF'],
    '--color-text-accent': ['#2556D8', '#A4C6FF'],
    '--color-icon-accent': ['#2556D8', '#8DB7FF'],
    '--color-on-accent': ['#FFFFFF', '#08182F'],
    '--color-border-blue': ['#2556D8', '#8DB7FF'],

    '--color-text-blue': ['#234FCA', '#A4C6FF'],
    '--color-icon-blue': ['#234FCA', '#8DB7FF'],
    '--color-background-blue': ['#E8EFFD', '#1C2C4C'],

    '--color-background-body': ['#F7F9FE', '#0A1020'],
    '--color-background-surface': ['#FFFFFF', '#111C32'],
    '--color-background-card': ['#FFFFFF', '#111C32'],
    '--color-background-popover': ['#FFFFFF', '#152440'],
    '--color-background-inverted': ['#101B36', '#FFFFFF'],
    '--color-background-muted': ['#101B360A', '#F1F5FF0A'],

    '--color-text-primary': ['#101B36', '#F1F5FF'],
    '--color-text-secondary': ['#4B5972', '#B4C2DE'],
    '--color-text-disabled': ['#71829C', '#7688AA'],
    '--color-icon-primary': ['#101B36', '#F1F5FF'],
    '--color-icon-secondary': ['#4B5972', '#B4C2DE'],
    '--color-icon-disabled': ['#71829C', '#7688AA'],

    '--color-border': ['#D7DEEC', '#31405C'],
    '--color-border-emphasized': ['#A7B6D0', '#53698F'],
    '--color-skeleton': ['#E0E8F6', '#233353'],
    '--color-track': ['#E0E8F6', '#233353'],

    '--color-overlay-hover': ['#101B360A', '#F1F5FF0A'],
    '--color-overlay-pressed': ['#101B3614', '#F1F5FF14'],
    '--color-shadow': ['rgba(16, 27, 54, 0.10)', 'rgba(0, 0, 0, 0.34)'],
  },
});
