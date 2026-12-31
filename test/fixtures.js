// Short synthetic snippets: only the parameter lines quoted from each tag's license
// (facts measured in revisoes/friccao-license-asof-r59.md, 2026-12-29). Not full license texts.
export const terraform160 = `License text copyright (c) 2020 MariaDB Corporation Ab, All Rights Reserved.
"Business Source License" is a trademark of MariaDB Corporation Ab.

Parameters

Licensor:             HashiCorp, Inc.
Licensed Work:        Terraform Version 1.6.0 or later. The Licensed Work is (c) 2023
                      HashiCorp, Inc.
Change Date:          Four years from the date the Licensed Work is published.
Change License:       MPL 2.0
`;
export const vault1150 = terraform160.replace(/Terraform Version 1\.6\.0/, 'Vault Version 1.15.0').replace('MPL 2.0', 'Mozilla Public License, version 2.0');
export const sentry2371 = `Business Source License 1.1

Parameters

Licensor:             Functional Software, Inc.
Licensed Work:        Sentry
Change Date:          2026-07-25
Change License:       Apache License, Version 2.0
`;
export const surreal100 = `Business Source License 1.1

Licensor:             SurrealDB Ltd.
Licensed Work:        SurrealDB 1.0.0
Change Date:          2027-04-01
Change License:       Apache License, Version 2.0
`;
export const directus1090 = `Business Source License 1.1

Licensor:             Monospace, Inc.
Licensed Work:        Directus
Change Date:          Three years from release date
Change License:       GNU General Public License v3.0
`;
export const emqxKafka520 = `Business Source License 1.1

Licensor:             Hangzhou EMQ Technologies Co., Ltd.
Licensed Work:        EMQX Enterprise Edition
Change Date:          2027-02-01
Change License:       Apache License, Version 2.0
`;
export const fslApache = `# Functional Source License, Version 1.1, Apache 2.0 Future License

## Abbreviation

FSL-1.1-Apache-2.0

### Change Date
... on the second anniversary of the date we make the Software available ...
`;
export const fslMit = fslApache.replace(/Apache 2\.0 Future/, 'MIT Future').replace('FSL-1.1-Apache-2.0', 'FSL-1.1-MIT');
export const fcl = `# Fair Core License, Version 1.0, ALv2 Future License

FCL-1.0-ALv2

... on the second anniversary of the date we make the Software available ...
`;
export const mit = `MIT License

Copyright (c) 2024 Example

Permission is hereby granted, free of charge, to any person obtaining a copy`;
export const apache = `
                                 Apache License
                           Version 2.0, January 2004
`;
export const mpl = `Mozilla Public License, version 2.0

1. Definitions`;
export const gpl3 = `                    GNU GENERAL PUBLIC LICENSE
                       Version 3, 29 June 2007`;
