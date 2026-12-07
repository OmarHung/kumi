import { Icon } from '../../components/Icon/Icon';
import { cx } from '../../lib/cx';
import styles from './Sites.module.css';

function isWebUrl(url: string): boolean {
  return /^https?:\/\//i.test(url);
}

interface SiteUrlProps {
  readonly url: string;
  readonly className?: string;
  /** 文字那一層的樣式（列裡太長時用省略號）。 */
  readonly textClassName?: string;
  /** 文字後面畫外部連結的圖示。 */
  readonly showsIcon?: boolean;
}

/** 網站的主要網址：外部連結，新分頁開。伺服器只收 http 與 https；萬一不是（舊資料）就只當文字，不做成連結。 */
export function SiteUrl({ url, className, textClassName, showsIcon = false }: SiteUrlProps) {
  const text = <span className={textClassName}>{url}</span>;
  if (!isWebUrl(url)) return <span className={cx(styles.url, className)}>{text}</span>;
  return (
    <a className={cx(styles.url, className)} href={url} target="_blank" rel="noopener noreferrer">
      {text}
      {showsIcon && <Icon name="externalLink" />}
    </a>
  );
}
