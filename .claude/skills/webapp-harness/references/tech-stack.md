# 기술 스택과 구현 기준

## 스택
- 순수 HTML, CSS, JavaScript(ES 모듈). 프레임워크와 빌드 도구는 쓰지 않는다. 외부 라이브러리는 최소화하고 CDN은 허용한다.
- 정적 사이트이며 GitHub Pages 배포를 전제로 한다. `.nojekyll`을 유지한다.
- 글은 `posts/*.md`, 목록은 `posts/index.json`, 마크다운 변환은 직접 만든 `js/markdown.js`.
- 로컬 확인은 `npx serve .`. `fetch`를 쓰므로 파일을 직접 열면 동작하지 않는다.

## 구조
```
index.html            메인 페이지. #app은 main.js가 다시 그리고, 카드는 그 바깥의 .app-list에 둔다
css/theme.css         공통 색상 변수(라이트/다크). 블로그와 모든 앱이 불러온다
css/style.css         블로그 전용 스타일
js/                   main.js(라우팅, 렌더링), markdown.js, frontmatter.js, theme.js
apps/{앱}/
  index.html  style.css  main.js  {로직}.js  preview.svg
  spec.md  review.md  codex-review.md  guides/
```
- `{로직}.js`에는 DOM과 `localStorage`를 쓰지 않는 순수 함수만 둔다. Node로 바로 검사할 수 있다.
- `main.js`는 입력, 렌더링, 저장을 맡는다.

## 앱의 `<head>`
테마 스크립트 → `theme.css` → `style.css` 순서를 지킨다. 블로그의 `theme` 값은 읽기만 한다.
```html
<script>
  (function () {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    function applyTheme() {
      let theme = null;
      try { theme = localStorage.getItem('theme'); } catch (e) {}
      if (theme !== 'light' && theme !== 'dark') theme = media.matches ? 'dark' : 'light';
      document.documentElement.setAttribute('data-theme', theme);
    }
    applyTheme();
    media.addEventListener('change', applyTheme);
    // 뒤로 가기로 복원된 페이지에 이전 테마가 남지 않게 다시 읽는다
    window.addEventListener('pageshow', applyTheme);
  })();
</script>
<link rel="icon" href="data:,">
<link rel="stylesheet" href="../../css/theme.css">
<link rel="stylesheet" href="style.css">
<script type="module" src="main.js"></script>
```

## 앱이 지킬 것
- 공통 색은 `theme.css` 변수로 쓰고, 앱에만 필요한 색은 앱의 `style.css`에 변수로 정의한다. 블로그의 `style.css`는 불러오지 않는다(본문과 버튼 스타일이 섞인다).
- 사용법 안내 문구를 화면에 넣는다. 돌아가기 링크는 `../../#/`.
- 375px에서 가로 스크롤이 없고, 조작 요소는 44×44px 이상, 글자 대비는 두 테마 모두 4.5:1 이상.
- 마우스, 터치, 키보드로 모두 쓸 수 있게 한다. `:focus-visible`과 `prefers-reduced-motion`을 지킨다.
- `localStorage` 키는 `{앱}:이름`으로 쓴다. 접근 실패와 손상된 값에도 앱이 열려야 한다.
- 사용자나 글에서 온 문자열을 HTML에 넣을 때는 이스케이프한다.
- 주석과 UI 문구는 한국어, 들여쓰기 2칸, 세미콜론 사용.

## 카드 (Embed)
`index.html`의 `.app-list` 끝에 추가한다. 주소 끝의 `/`가 없으면 `npx serve`에서 CSS와 JS가 404가 된다.
```html
<li>
  <a class="app-card" href="apps/{앱}/">
    <img class="app-card-preview" src="apps/{앱}/preview.svg" alt="" width="320" height="200" loading="lazy">
    <span class="app-card-body">
      <strong class="app-card-title">{제목}</strong>
      <span class="app-card-desc">{한두 문장 설명}</span>
    </span>
  </a>
</li>
```

## 검증 방법
- 순수 함수는 Node로 실행한다. 정상 입력뿐 아니라 깨뜨리려는 입력과 무작위 입력을 쓴다.
- 화면은 Chrome에서 라이트/다크, 데스크톱, 375px로 본다. 콘솔 오류와 404도 확인한다.
- 리팩터링은 수정 전후의 화면이나 출력이 같은지 비교한다.
- 숨은 탭에서는 CSS 전환이 멈춘다. 색을 재기 전에 전환을 끝내거나 탭을 보이게 한다.
- 임시 파일은 저장소 밖에 두고, 직접 띄운 서버와 브라우저만 종료한다.
