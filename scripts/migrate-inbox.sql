create table if not exists mention_reads (
  subject text not null,
  mention_key text not null,
  read_at timestamptz not null default now(),
  primary key (subject, mention_key)
);

create index if not exists mention_reads_subject_idx on mention_reads (subject, read_at desc);
