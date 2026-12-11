import { screenHref } from './useHashRoute'
import styles from './Shell.module.css'

export function Brand() {
  return (
    <a className={styles.brand} href={screenHref('flow')} aria-label="WhiteEye 거래 흐름">
      <img src={import.meta.env.BASE_URL + 'whiteeye-brand-logo.svg'} width="64" height="56" alt="" />
      <span className={styles.brandName}>
        <strong>White<em>Eye</em></strong>
        <small>이상거래 모니터링 관제</small>
      </span>
    </a>
  )
}
