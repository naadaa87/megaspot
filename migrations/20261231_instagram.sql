-- 인스타그램 새 게시물 (2026-12-31) · 새 표 두 개만 만듭니다. 첫 요청 때 자동으로 만들어지므로 직접 실행하지 않아도 됩니다.
CREATE TABLE IF NOT EXISTS instagram_posts (   -- 인스타그램에서 가져온 새 게시물 (2026-12-31) · 공개한 것만 홈페이지에 보임
  id TEXT PRIMARY KEY,                      -- 인스타그램 미디어 번호
  code TEXT NOT NULL,                       -- 게시물 주소의 짧은 번호
  kind TEXT NOT NULL,                       -- reel | post
  status TEXT NOT NULL DEFAULT 'pending',   -- pending 확인 대기 | published 공개 | hidden 숨김 | removed 인스타그램에서 삭제됨
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',            -- 홈페이지에 보이는 짧은 설명
  caption TEXT NOT NULL DEFAULT '',         -- 인스타그램 원문 (관리자 참고용)
  cats TEXT NOT NULL DEFAULT '[]',          -- hall1 | hall2 | food | tip | host
  home INTEGER NOT NULL DEFAULT 0,          -- 첫 화면에도 보이기 (릴스만)
  permalink TEXT NOT NULL,
  posted_at TEXT NOT NULL,
  published_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_instagram_posts_status ON instagram_posts(status, posted_at);
CREATE TABLE IF NOT EXISTS instagram_media (   -- 게시물의 사진(복사본)과 영상 표지 · 영상은 재생할 때 주소를 새로 받음
  post_id TEXT NOT NULL,
  sort INTEGER NOT NULL,
  kind TEXT NOT NULL,                       -- image | video
  media_id TEXT NOT NULL,
  mime TEXT NOT NULL,
  body TEXT NOT NULL,                       -- base64
  url TEXT,                                 -- 영상 임시 주소
  url_at TEXT,
  PRIMARY KEY (post_id, sort)
);
