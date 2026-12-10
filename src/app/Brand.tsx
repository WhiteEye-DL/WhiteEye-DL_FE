import { screenHref } from './useHashRoute'
import styles from './Shell.module.css'

export function Brand() {
  return (
    <a className={styles.brand} href={screenHref('flow')} aria-label="WhiteEye 거래 흐름">
      <img src={import.meta.env.BASE_URL + 'whiteeye-brand-logo.svg'} width="55" height="48" alt="" />
      <strong>WhiteEye</strong>
    </a>
  )
}
