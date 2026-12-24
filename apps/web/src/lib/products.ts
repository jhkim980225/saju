import type { ProductDto } from '@saju/shared';
import { IS_TOSS, isNativeApp } from '@/lib/platform';

/**
 * 상품 진열·판매 가능 판정. 상점, 상품 고르기 목록, 결제 시트, 잠금 카드가 같은 판정을 쓰도록 여기에 모은다.
 *
 * webCheckout 은 웹 결제창(그로블) 연결 여부다. 서버가 그로블 설정은 있는데 그 상품의 결제창만 연결되지 않았을 때 false 로 내려 준다.
 * 칸이 없으면 연결된 것으로 본다. 앱(인앱결제)과 토스 미니앱은 그로블을 쓰지 않으므로 이 값을 보지 않는다.
 */

/** 이 빌드에서 진열하는가. 웹은 결제창이 연결되지 않은 상품을 숨긴다 */
export const isListed = (p: ProductDto) => isNativeApp() || IS_TOSS || p.webCheckout !== false;

/** 지금 살 수 있는가 */
export const isBuyable = (p: ProductDto) => p.purchasable && !p.comingSoon && isListed(p);
