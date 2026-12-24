[Original guide](README.md)

# ZhirenHub

ZhirenHub is a student-run WeChat mini program for forming dormitory groups. Students complete a profile, review suggestions, send invitations and confirm a group before choosing a room type.

## Getting started

Read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and [docs/API.md](docs/API.md) before editing the applications under [apps](apps/). Use the example environment files with a test database and synthetic student records. Keep real credentials, identity documents and rosters outside the repository.

## WeChat development

Use your own test application ID in both project configuration files. Set the test environment in `cloudbaserc.json` and your local environment file. After installing dependencies, run `corepack pnpm build:cloudfunction` to generate the function entry point before opening the project in WeChat Developer Tools. See the [setup guide](docs/WECHAT_CLOUDBASE_SETUP.md).
