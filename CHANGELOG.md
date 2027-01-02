# Changelog

## [3.2.1](https://github.com/walnuss0815/vyos-client/compare/v3.2.0...v3.2.1) (2027-01-02)


### Bug Fixes

* **deps:** update go dependencies ([19e8eb2](https://github.com/walnuss0815/vyos-client/commit/19e8eb2d50af71b71541b4c70a29a6d3ecd6a99d))


### Documentation

* update the Dashboard screenshot ([4f243fe](https://github.com/walnuss0815/vyos-client/commit/4f243fe62b398561b70b8eb702136fd3f36f5722))

## [3.2.0](https://github.com/walnuss0815/vyos-client/compare/v3.1.0...v3.2.0) (2027-01-02)


### Features

* add a version file for VyOS Stream ([33653ad](https://github.com/walnuss0815/vyos-client/commit/33653ad1ad7346353d372eda23b0a4805b20d3e9))
* keep the running VyOS after an install ([fa71b5d](https://github.com/walnuss0815/vyos-client/commit/fa71b5dc7728ea7bd9c9b32b6af0d2ccf008f345))
* **ui:** choose Rolling, Stream or an own file ([b989768](https://github.com/walnuss0815/vyos-client/commit/b989768f95c07f8932a35b6cb7fb98d08fe41476))
* **ui:** follow the design guide in shared parts ([696d084](https://github.com/walnuss0815/vyos-client/commit/696d084ed6087e61a93ae5c14cfe80c42776f084))
* **ui:** lead through an update of VyOS ([ac59965](https://github.com/walnuss0815/vyos-client/commit/ac59965ac80c456db801447730abf44b608751e4))
* **ui:** let tables pick their layout by width ([12fb4b0](https://github.com/walnuss0815/vyos-client/commit/12fb4b0261bb0c91b8d594859a4d9f300cfd2657))
* **ui:** merge columns of the widest tables ([565f0b8](https://github.com/walnuss0815/vyos-client/commit/565f0b8b4e36ceab7d6b2185a7e7b5d0a3e18626))
* **ui:** scroll from the search to a policy list ([72b16cf](https://github.com/walnuss0815/vyos-client/commit/72b16cf6af875487ae04d34fed81403b53e2362d))
* **ui:** show all pages of an area as tabs ([6e9e483](https://github.com/walnuss0815/vyos-client/commit/6e9e483626fd939020a2915d603c00307e33bc91))
* **ui:** show interfaces by the design guide ([1f8dd55](https://github.com/walnuss0815/vyos-client/commit/1f8dd55e88b42bc9a78614637e7a807de3762fac))
* **ui:** show protocols by the design guide ([974c869](https://github.com/walnuss0815/vyos-client/commit/974c869333a1a0f2c5c5c41df97ebc0e295262c4))
* **ui:** show security pages by the design guide ([5dc72b9](https://github.com/walnuss0815/vyos-client/commit/5dc72b9a49e41885bc9c186da337e16805281044))
* **ui:** show services by the design guide ([0c72ee8](https://github.com/walnuss0815/vyos-client/commit/0c72ee841768da5dad384a2adac25351f5f8820c))
* **ui:** show system pages by the design guide ([7ec38ab](https://github.com/walnuss0815/vyos-client/commit/7ec38abc51cd09cc1812ca5ff7dfcaf80399080b))


### Bug Fixes

* a change can't run again after a restart ([8eee8d5](https://github.com/walnuss0815/vyos-client/commit/8eee8d5827da400a8f567461a108821a58b91142))
* a small file without a version can be merged ([6f6a8a3](https://github.com/walnuss0815/vyos-client/commit/6f6a8a3a1046ccf508fd2d48963fa31faf8a9863))
* an old tab can't act as another user ([790ce25](https://github.com/walnuss0815/vyos-client/commit/790ce259839e17d36187a60f221f3f17a6ec4801))
* answer a slow read before the server closes ([6e393a4](https://github.com/walnuss0815/vyos-client/commit/6e393a4a427b3ed6667e2cc1f2286ae08ea58d7d))
* bind bridge example's UI port to the LAN ([a92cde7](https://github.com/walnuss0815/vyos-client/commit/a92cde7faa7066950ea20ba39dcba5f2361238c5))
* check in the backend before save and reboot ([bcac11e](https://github.com/walnuss0815/vyos-client/commit/bcac11e5960649bdb18b76c3582acd950c031cc3))
* close gaps around changes without an answer ([7eaf337](https://github.com/walnuss0815/vyos-client/commit/7eaf3377809b019369a204ac9856587bca551c39))
* cut a log to its last lines before masking ([82fb204](https://github.com/walnuss0815/vyos-client/commit/82fb20471cf19d9f33d5df0601fc9332b49c3dcb))
* don't ask VyOS for each system info ([7f84b56](https://github.com/walnuss0815/vyos-client/commit/7f84b5648577bf7ee7b527680c79f34ec64998b2))
* don't limit how often a commit is confirmed ([575fd04](https://github.com/walnuss0815/vyos-client/commit/575fd0466e60d7eeb7eab792b34998dd7d85acf0))
* don't take a busy router for a wrong password ([2f626d8](https://github.com/walnuss0815/vyos-client/commit/2f626d826e837f33edfd918e14a255d090b88aa2))
* keep a queue that the browser can't store ([e8f919b](https://github.com/walnuss0815/vyos-client/commit/e8f919bb99a334107735140060d1e2c0b2f2ed10))
* keep the focus when a new row is deleted ([9870da0](https://github.com/walnuss0815/vyos-client/commit/9870da0ede0e394c69f289b9392111dfec96c6f4))
* limit what a request without a login can send ([ff4daee](https://github.com/walnuss0815/vyos-client/commit/ff4daee86bca51c5dff4ec5e358ab27debd40dde))
* log who changes something and who signs in ([628e110](https://github.com/walnuss0815/vyos-client/commit/628e11016c3c860cc5043e11bb7ff0acde716b4e))
* mask logins in four more addresses ([5672853](https://github.com/walnuss0815/vyos-client/commit/5672853ac46f3aa738edd6ea25f85071a485ec8a))
* mask secrets in rollbacks and binary logs ([b657d43](https://github.com/walnuss0815/vyos-client/commit/b657d43fcafc0b4fb41d7d7a3acdfaf1512fbb29))
* move a rule without writing all the others ([1a132e7](https://github.com/walnuss0815/vyos-client/commit/1a132e75f98b5f5bf571b9925340164f02e88b7f))
* queue changes without HTTPS too ([c65ce09](https://github.com/walnuss0815/vyos-client/commit/c65ce09400f2f8d96305eb34e1849057ce457ca0))
* read a big routing table with less memory ([341e7a9](https://github.com/walnuss0815/vyos-client/commit/341e7a9d51e291b05b54eee8b2a140c13c12a2cb))
* refuse changes while another is unconfirmed ([9af1f04](https://github.com/walnuss0815/vyos-client/commit/9af1f047ac7c06b80ed88a1fd93c9ff4cee1ba3e))
* refuse options in configuration paths ([479ae6d](https://github.com/walnuss0815/vyos-client/commit/479ae6d2b873e6d8b7f16e7b99248f031166a9b7))
* run a change once if the browser repeats it ([cba1825](https://github.com/walnuss0815/vyos-client/commit/cba1825b371abada0a6f94473ec1082546a88ffc))
* say what to do when a commit is too large ([43c83ee](https://github.com/walnuss0815/vyos-client/commit/43c83ee3eb309b3b7a12ee14de764762163b359e))
* say where else the issuer of a CA is missing ([507e55f](https://github.com/walnuss0815/vyos-client/commit/507e55ffc4b3731fae26bba28bb27d00418cfa2b))
* show the time left to keep a change ([046c909](https://github.com/walnuss0815/vyos-client/commit/046c909d7836ab620be7fb0ec0d20e2440e86254))
* take as long for users with a locked password ([d749432](https://github.com/walnuss0815/vyos-client/commit/d7494325dd896165d4d4eb03f3ea9c28389afd75))
* **ui:** ask about access in four more cases ([e3c36ae](https://github.com/walnuss0815/vyos-client/commit/e3c36ae27042874ac2c8af39776a721b40dbfa94))
* **ui:** ask only where a rule can cost the access ([2f3564a](https://github.com/walnuss0815/vyos-client/commit/2f3564a90499765cabfbfa10ce43ae678793211f))
* **ui:** hide a revealed secret after two minutes ([36a663e](https://github.com/walnuss0815/vyos-client/commit/36a663e83664651ae90a694501117398db16a499))
* **ui:** judge the way to the user the same ([b453d22](https://github.com/walnuss0815/vyos-client/commit/b453d224450f8283ad8c672335b9de1c9e53139e))
* **ui:** keep a secret that nothing has changed ([f728778](https://github.com/walnuss0815/vyos-client/commit/f728778de833e12e76cbb67740dd84516fb07868))
* **ui:** keep the search alive in newer browsers ([1aecce1](https://github.com/walnuss0815/vyos-client/commit/1aecce150756e8ae93c86db3d803e838a6fcf0ee))
* **ui:** name a lost connection at "Keep changes" ([a1ce168](https://github.com/walnuss0815/vyos-client/commit/a1ce16884dcd3f094a2ec2f3c0d310761c0706a2))
* **ui:** say early that a live system can't update ([dea552d](https://github.com/walnuss0815/vyos-client/commit/dea552d1a130d504cee25d170f498c763c628273))
* **ui:** say what happens if a change cuts you off ([ad0b8ed](https://github.com/walnuss0815/vyos-client/commit/ad0b8ed069622dacc21442b76d523f260c21fbcf))
* wait for a change whose answer was lost ([dae62cd](https://github.com/walnuss0815/vyos-client/commit/dae62cd1cdc63358dcbebe71fba0a988df01ffcb))
* warn before renumbering destination NAT ([10a537f](https://github.com/walnuss0815/vyos-client/commit/10a537f048bd9f142ebcd9ecb6603eed168340fd))


### Performance Improvements

* queue thousands of changes at once ([51ac20f](https://github.com/walnuss0815/vyos-client/commit/51ac20fb88b59ed22571373bf877edf5f43fdf40))
* show long rule and interface lists in part ([9c4adc0](https://github.com/walnuss0815/vyos-client/commit/9c4adc0817f00552a05708ad620fd1d5913151e8))


### Documentation

* add a design guide for pages ([76c79b9](https://github.com/walnuss0815/vyos-client/commit/76c79b9ca032eca83837c3b1f8e18a75f7c13a83))
* describe security as the code works ([756cc1e](https://github.com/walnuss0815/vyos-client/commit/756cc1e2d6888bb6b3b1bef9aa0510deb0654c15))

## [3.1.0](https://github.com/walnuss0815/vyos-client/compare/v3.0.0...v3.1.0) (2027-01-01)


### Features

* **api:** export a certificate with its key ([9f1cb5e](https://github.com/walnuss0815/vyos-client/commit/9f1cb5e7a0a00c86a90402537bf5d85adec1c85f))
* **api:** generate key pairs and OpenSSH keys ([64b730a](https://github.com/walnuss0815/vyos-client/commit/64b730aea9dfb1c0ce07698ca28b0c7c1c88346b))
* generate certificates and revocation lists ([15de187](https://github.com/walnuss0815/vyos-client/commit/15de18753b2a1c1eae7233ac6ea77ba968d20a3d))
* renumber firewall and NAT rules ([1e46a81](https://github.com/walnuss0815/vyos-client/commit/1e46a81b76f9e3c6b344c36b864b4a652d85cb4a))
* **ui:** download a certificate with its key ([8f4dfa9](https://github.com/walnuss0815/vyos-client/commit/8f4dfa9e5e41386524b3f4b14c2928baa84fd6b8))
* **ui:** generate CAs and certificates ([852346d](https://github.com/walnuss0815/vyos-client/commit/852346dcee928e355bbd3c961d9623bd61448e0b))
* **ui:** generate keys and pre-shared secrets ([a13abc1](https://github.com/walnuss0815/vyos-client/commit/a13abc1240df8a35f0bc364755bb420fe01c93be))
* **vpn:** create files for VPN clients ([8e1749f](https://github.com/walnuss0815/vyos-client/commit/8e1749f1bcba005b823dbaab790954c0032b2280))


### Bug Fixes

* **ui:** commit rules with an empty description ([f87298d](https://github.com/walnuss0815/vyos-client/commit/f87298d3f5096b31875924a9e1c03d91afd663e7))
* **ui:** lock rules until their numbers are loaded ([c232b8b](https://github.com/walnuss0815/vyos-client/commit/c232b8b1ca2d5c22df97b7258c5679d67993ba1e))
* **ui:** warn about a CA whose issuer isn't chosen ([bf5b768](https://github.com/walnuss0815/vyos-client/commit/bf5b76819944bccef0bd01ee324461c756eb8bba))


### Performance Improvements

* **ui:** store queued changes of one action once ([cd0e273](https://github.com/walnuss0815/vyos-client/commit/cd0e2731b3fbb96e2482dd56068e495ac2268101))

## [3.0.0](https://github.com/walnuss0815/vyos-client/compare/v2.12.0...v3.0.0) (2027-01-01)


### ⚠ BREAKING CHANGES

* **auth:** Users of VyOS with a one-time code can't sign in with the password alone any more. Without the phone, sign in as another user and remove the code under System > Users, or run `delete system login user <name> authentication otp`, `commit` and `save` on the command line, for example over SSH with a key. AUTH_MODE=static never asks for a code.

### Features

* ask for the password to reveal a secret ([4f6cb6f](https://github.com/walnuss0815/vyos-client/commit/4f6cb6f10ffdc3e146874d21444b8317d229ecc5))
* **auth:** ask for one-time codes at the login ([78284d0](https://github.com/walnuss0815/vyos-client/commit/78284d0353a85cdc8a5d8c540f8269d0cd634bca))
* **ui:** show the log on the page of a container ([a5bcb81](https://github.com/walnuss0815/vyos-client/commit/a5bcb81932c8a8e396849c5a9f49787affc8d7b7))
* **ui:** show the vendor of devices by MAC address ([bcb6283](https://github.com/walnuss0815/vyos-client/commit/bcb62838f7fb2abad72e70c3eba33dda4eaccabf))


### Bug Fixes

* **ui:** forget revealed secrets that can be old ([26de732](https://github.com/walnuss0815/vyos-client/commit/26de732f393113605f39ccbacffe215b90d3dc1c))
* **ui:** keep a cleared log cleared while polling ([627d364](https://github.com/walnuss0815/vyos-client/commit/627d36415228a7f60a6f79a7283604995da73216))
* **ui:** say that an install sets the default image ([4ad24da](https://github.com/walnuss0815/vyos-client/commit/4ad24da0d8acdcd53cf13e247b3ef8cecdac3d61))
* **ui:** use the login texts in the password dialog ([f1fd0da](https://github.com/walnuss0815/vyos-client/commit/f1fd0dadf437bd4bf002083dd5336989f2e3ef1b))
* **vyos:** read the log right after New Year ([2fcdedc](https://github.com/walnuss0815/vyos-client/commit/2fcdedc1344d0b073fafa866c0a6e42672c7c25e))


### Documentation

* fix two placeholders in the examples ([339ad23](https://github.com/walnuss0815/vyos-client/commit/339ad2394b94bb6e328f78a9720a6ab057528a6f))

## [2.12.0](https://github.com/walnuss0815/vyos-client/compare/v2.11.1...v2.12.0) (2027-01-01)


### Features

* **api:** let commits of several users take turns ([3647b7a](https://github.com/walnuss0815/vyos-client/commit/3647b7a41ff4f35b046d0646bfa7e90167f10549))
* **dhcp-relay:** tell which DHCPv6 server address to use ([1cb6019](https://github.com/walnuss0815/vyos-client/commit/1cb6019c2790bf23b1f9ff18831cdcb0387dded1))
* **hardware:** say when VyOS refuses the sensors ([3ec6626](https://github.com/walnuss0815/vyos-client/commit/3ec66260da100aa2df96a34e69b98d5900095775))
* **ui:** show what VyOS says to a change ([f8a977f](https://github.com/walnuss0815/vyos-client/commit/f8a977fada32ab7ced28ca9b0957fcf6dd773ad4))


### Bug Fixes

* **interfaces:** show a real state for mobile and tunnels ([8d837e6](https://github.com/walnuss0815/vyos-client/commit/8d837e68fa305f9780c8bfa5c3bf5cff9504cb25))
* **ui:** hide late answers from the next user ([6ee7b64](https://github.com/walnuss0815/vyos-client/commit/6ee7b64b8384f2faedcd18729845ee661d92e92a))
* **ui:** keep unsaved commits to their user ([d73c988](https://github.com/walnuss0815/vyos-client/commit/d73c9887f537aa1e67495b9b64bc89469954ec8a))
* **vyos:** name the answer when sensors are refused ([7c6d73a](https://github.com/walnuss0815/vyos-client/commit/7c6d73a9756e56e40dfe7766a0a078ab9e726ee1))


### Documentation

* **e2e:** drop mentions of bootstrap.exp ([5b2fc3d](https://github.com/walnuss0815/vyos-client/commit/5b2fc3d46a71af418d03e66ff136bd68921bac55))

## [2.11.1](https://github.com/walnuss0815/vyos-client/compare/v2.11.0...v2.11.1) (2026-12-31)


### Documentation

* make it easier for new users to get started ([e65ec71](https://github.com/walnuss0815/vyos-client/commit/e65ec71b3e669cbdc77dd6bc00d1595865c2b878))
* use a version number for the image ([1dc25f6](https://github.com/walnuss0815/vyos-client/commit/1dc25f6c8db2f3d6bb35aa39eb2b824a99b39cd1))
* use the real repository name in .env.example ([681628b](https://github.com/walnuss0815/vyos-client/commit/681628b1c6f4ae15901dc42caaa8ed2822518928))

## [2.11.0](https://github.com/walnuss0815/vyos-client/compare/v2.10.0...v2.11.0) (2026-12-31)


### Features

* **api:** list the options of the router ([474e116](https://github.com/walnuss0815/vyos-client/commit/474e1169bfc6871951de21bb2f2c014ef6867c65))
* **policy:** add access lists and more matches ([14f7d81](https://github.com/walnuss0815/vyos-client/commit/14f7d813d10cf4c2845d2cce59e706e3a3f7dbe9))
* **routing:** add all options of BGP ([dfd0a1d](https://github.com/walnuss0815/vyos-client/commit/dfd0a1df3f0837c7333cc5d2cf8673fa483820dc))
* **routing:** add all options of OSPF ([0e2b67f](https://github.com/walnuss0815/vyos-client/commit/0e2b67f8e28f74961f6933dd69362336cec3151a))
* **routing:** add BFD, fixed ARP and IGMP proxy ([c478595](https://github.com/walnuss0815/vyos-client/commit/c478595247ece5ff929c153b0779c818b3aebc63))
* **routing:** add BGP of VRFs and other families ([7ef3585](https://github.com/walnuss0815/vyos-client/commit/7ef35853623e8e3cb7c6fe658c078f222a60d506))
* **routing:** add failover and routes of a VRF ([b4b0aca](https://github.com/walnuss0815/vyos-client/commit/b4b0aca0f2b528731941db5535b4f3ae97d74cb5))
* **routing:** add IS-IS and OpenFabric ([863bdde](https://github.com/walnuss0815/vyos-client/commit/863bddeccedb6faaeaa2119d34822f3629e99c6a))
* **routing:** add MPLS and segment routing ([c5a4dd1](https://github.com/walnuss0815/vyos-client/commit/c5a4dd113c9835c23ed319f11840ec16f1b7d797))
* **routing:** add PIM for IPv4 and IPv6 ([5cbccc9](https://github.com/walnuss0815/vyos-client/commit/5cbccc9689a381ff38994cb9e0af2aaada6e0a1f))
* **routing:** add RIP, Babel and RPKI ([037760d](https://github.com/walnuss0815/vyos-client/commit/037760d474e3ffb886af0eebc5a01134cd71bd70))
* **service:** add the DHCP server of a VRF ([ac82500](https://github.com/walnuss0815/vyos-client/commit/ac825003710397148e3e51104b3608d973e7fd67))
* **service:** add the DHCPv6 server of a VRF ([888b86f](https://github.com/walnuss0815/vyos-client/commit/888b86f068e9ae7c7f693c049544f38594062962))
* **ui:** hide fields that the router lacks ([cfdb001](https://github.com/walnuss0815/vyos-client/commit/cfdb001f8821352cae8c38fcf7f006d3fbf70606))
* **ui:** hide pages that the router lacks ([69c2b4e](https://github.com/walnuss0815/vyos-client/commit/69c2b4ea7e72903057c48935adfad47f283dbea6))
* **ui:** hide what the router lacks in routing ([cd1106d](https://github.com/walnuss0815/vyos-client/commit/cd1106d1be14d7f40509ea3376ca5e312b0f83ae))
* **ui:** hide what the router lacks in services ([d3fd3c9](https://github.com/walnuss0815/vyos-client/commit/d3fd3c94b6c97f895d0f47f84b74a78c0d541383))
* **ui:** hide what the router lacks in traffic ([0bf06f5](https://github.com/walnuss0815/vyos-client/commit/0bf06f5e1e3ffc342bb5b9f82d64540e637ffb51))
* **ui:** know the options of the router ([b6f15aa](https://github.com/walnuss0815/vyos-client/commit/b6f15aab1d461f5ae13e38bb1fb3dda586aa4e9c))


### Bug Fixes

* **api:** restore the revision that was chosen ([d371988](https://github.com/walnuss0815/vyos-client/commit/d371988c11749072dd846fb33034144e0e40a165))
* **api:** send no reads while a commit runs ([e96d5d8](https://github.com/walnuss0815/vyos-client/commit/e96d5d885b36f8350980b4336ff1d6e08dc20b0a))
* **e2e:** drop the old option list before a run ([82cb884](https://github.com/walnuss0815/vyos-client/commit/82cb88418ee1ca0419e42008c726b25ee4a48b56))
* **e2e:** list VRF options under their area ([95de62d](https://github.com/walnuss0815/vyos-client/commit/95de62dfef4d9e5cba426e3e37117efe1ae78c1a))
* **e2e:** name tested versions by their release ([3396e9e](https://github.com/walnuss0815/vyos-client/commit/3396e9ed546e813645f8b3cbdae537a2f2dc8806))
* **routing:** check and warn more in BGP ([953a759](https://github.com/walnuss0815/vyos-client/commit/953a7598839bec1d2e03ad81ad36faedf9fb90cc))
* **routing:** check and warn more in OSPF ([c46b6d5](https://github.com/walnuss0815/vyos-client/commit/c46b6d586501855e761ccce48facad870ed214d3))
* **routing:** check BGP families and VRFs better ([336cb4b](https://github.com/walnuss0815/vyos-client/commit/336cb4b6ccf90205c3e67176dcc0864423beb1fe))
* **routing:** name all changes that end LDP ([e3d5c00](https://github.com/walnuss0815/vyos-client/commit/e3d5c00a6946ec318316fd1458ab37e744dab19c))
* **routing:** say how to protect SRv6 segments ([a16492e](https://github.com/walnuss0815/vyos-client/commit/a16492e74eb459c991bba5cd0ef012da4d4d2b4f))
* **routing:** say what stays active in a VRF ([ebbce35](https://github.com/walnuss0815/vyos-client/commit/ebbce359b3a175c2c1d64cce3f826eee423eefd1))
* **routing:** warn about labels of VPN networks ([d851618](https://github.com/walnuss0815/vyos-client/commit/d851618a0dd365ca065b1b4a6da5f11df43f61f6))
* **routing:** warn about the password of an area ([7bab1c9](https://github.com/walnuss0815/vyos-client/commit/7bab1c94178ef6563ebcd87f159f3c49fc8f1564))
* **routing:** warn and read more reliably ([3f4ce9a](https://github.com/walnuss0815/vyos-client/commit/3f4ce9a203320ecce791de35423193e03f6d6979))
* **routing:** warn before access is lost ([1c75cc1](https://github.com/walnuss0815/vyos-client/commit/1c75cc173aa30342f4b3021fa8225b0ae0e16059))
* **routing:** warn before keys cut off neighbors ([6268c3f](https://github.com/walnuss0815/vyos-client/commit/6268c3fe20425e3e698ef2422617aed82e4d7133))
* **routing:** warn before LDP sessions end ([58ed7b3](https://github.com/walnuss0815/vyos-client/commit/58ed7b340ecd0bdff1064419e9cc11c51b0520bf))
* **routing:** warn only when something is lost ([4f4020f](https://github.com/walnuss0815/vyos-client/commit/4f4020f78c4b1245e896f8194168bd98f9b92ab6))
* **service:** give better advice on DHCPv6 ([a2ba5f7](https://github.com/walnuss0815/vyos-client/commit/a2ba5f75c080c5278c94f186a38ec21f2883dd33))
* **ui:** forget the input of fields that vanish ([fbc007f](https://github.com/walnuss0815/vyos-client/commit/fbc007f85ff1d9511568ef8843c2daa45960473f))
* **ui:** use the names that the router knows ([b1c41e1](https://github.com/walnuss0815/vyos-client/commit/b1c41e12fa868175afe600de2aa4dbfd82375c16))


### Documentation

* correct two notes on tests and VPN ([357131f](https://github.com/walnuss0815/vyos-client/commit/357131fd498e6c8a1b3ce111fa7ae14adb214581))
* explain the parity with VyOS versions ([d87829b](https://github.com/walnuss0815/vyos-client/commit/d87829bb80daf5227cf76d7cc1301d38bee4c90a))
* say what the parity page really lists ([ec5ef23](https://github.com/walnuss0815/vyos-client/commit/ec5ef23319988e9a62f290dcbab0dbdbecb7d39c))
* show the parity with VyOS versions ([24b588b](https://github.com/walnuss0815/vyos-client/commit/24b588bbf703e142f1551cc0ae267fa36e6a8490))
* update the parity with VyOS versions ([f7e28fc](https://github.com/walnuss0815/vyos-client/commit/f7e28fcf7ab516e24ac9d1a517b624c99fd97dbd))

## [2.10.0](https://github.com/walnuss0815/vyos-client/compare/v2.9.1...v2.10.0) (2026-12-29)


### Features

* add a Diagnostics page ([dcb8d12](https://github.com/walnuss0815/vyos-client/commit/dcb8d12fe85dfe0faf54bb04336590a3294ffbd3))
* add a full backup and its restore ([0a102f0](https://github.com/walnuss0815/vyos-client/commit/0a102f005c7379084dec8818293d0af37b77bb9c))
* add PPPoE and IPoE server and CGNAT ([a54461a](https://github.com/walnuss0815/vyos-client/commit/a54461a22a3183f3fc87096b6805bb1f21e54c2e))
* add the history of the configuration ([70eda23](https://github.com/walnuss0815/vyos-client/commit/70eda23b14a1b19a0fb56d3db906a28d7da5f864))
* add the missing options of existing pages ([0676569](https://github.com/walnuss0815/vyos-client/commit/06765694a98d446265cd22c43529692ffc01cf7f))
* add WireGuard ([62be119](https://github.com/walnuss0815/vyos-client/commit/62be119b9e03759a4cd864c6a20fc883760a8936))
* **dashboard:** keep charts on other pages ([317a201](https://github.com/walnuss0815/vyos-client/commit/317a201b7b4acb9176b9fc32ac091534b087e6e7))
* **dashboard:** record in background tabs ([3702c38](https://github.com/walnuss0815/vyos-client/commit/3702c380cf68766ecc89faa409cc8bb1877ee5b4))
* **firewall:** add bridge and raw rulesets ([a8515b5](https://github.com/walnuss0815/vyos-client/commit/a8515b5b08ff6bb05bd5c2094b55198e0c6fa598))
* **firewall:** add countries and more groups ([6d8adad](https://github.com/walnuss0815/vyos-client/commit/6d8adad3ab2c0ff46e2db04cb2ca64dc1371363a))
* **firewall:** add the missing options of rules ([1cee865](https://github.com/walnuss0815/vyos-client/commit/1cee8657f6e67e6cc24048a520df208d7215ed86))
* **firewall:** show hits of firewall and NAT rules ([dfc2020](https://github.com/walnuss0815/vyos-client/commit/dfc20209c10c241402b41e23a721f706f688d1eb))
* **interfaces:** add OpenVPN ([97b5939](https://github.com/walnuss0815/vyos-client/commit/97b59394b8eeaeeb782855629443ebc732b2601b))
* **interfaces:** add PPPoE, DHCP options and IPv6 ([69b4b14](https://github.com/walnuss0815/vyos-client/commit/69b4b14becc96ec9e83a49210d2256198f7f8109))
* **interfaces:** add tunnels, VTI, dummy and loopback ([dcf47c8](https://github.com/walnuss0815/vyos-client/commit/dcf47c88747fecbd15ce0d1326a83e48fb015899))
* **interfaces:** add VLANs of bridge ports ([8b83808](https://github.com/walnuss0815/vyos-client/commit/8b8380853807153f59b72255aee291d9a9200fa0))
* **interfaces:** add VXLAN, MACsec, QinQ and more ([9308727](https://github.com/walnuss0815/vyos-client/commit/9308727cab992b357cd9ee98825b140f7d140152))
* **interfaces:** add Wi-Fi, mobile and SSTP ([c2dfbdb](https://github.com/walnuss0815/vyos-client/commit/c2dfbdbddca3687b1775cb51d120b3773843d6d6))
* **nat:** add NAT66 and NAT64 ([fedbd5c](https://github.com/walnuss0815/vyos-client/commit/fedbd5ce1c9aee739e9ecabc15ce686cb84cb8cc))
* **nat:** add the missing options of rules ([712be91](https://github.com/walnuss0815/vyos-client/commit/712be91d0c148865b72bbb707471eba549af4130))
* **nat:** filter the active translations by port and protocol ([23de0fc](https://github.com/walnuss0815/vyos-client/commit/23de0fce2a4fd4ed03d5deba7757d8ef343d6ea4))
* **nat:** show the active NAT translations ([2cee84f](https://github.com/walnuss0815/vyos-client/commit/2cee84fae3bc7358a12c0a11fb0b750cfdd8ca5a))
* **policy:** add policy routes and routing tables ([e4bcbf8](https://github.com/walnuss0815/vyos-client/commit/e4bcbf858ad50ee1ec870385ce479d47a09d8f3c))
* **routing:** show the state of BGP and OSPF neighbors ([ef2695a](https://github.com/walnuss0815/vyos-client/commit/ef2695a4b3f4ceedc517d76844d13c906c8947c1))
* **service:** add own DNS records ([241bef7](https://github.com/walnuss0815/vyos-client/commit/241bef772930f345cf5d16395dc71b3b7a83fa92))
* **service:** add Telegraf, Suricata, config sync ([78462e7](https://github.com/walnuss0815/vyos-client/commit/78462e77a3dbbca166ed2dfdf21527d520ea6c03))
* **service:** add the missing DHCP options ([348eeb0](https://github.com/walnuss0815/vyos-client/commit/348eeb00327c5b1fa4ea95a8cc9ae96e6c08fdf2))
* **service:** add web proxy and stunnel ([978a97b](https://github.com/walnuss0815/vyos-client/commit/978a97bab6377a0c45a4a12da04c1092c59ee144))
* **service:** show the texts of own DNS records ([fc2efc0](https://github.com/walnuss0815/vyos-client/commit/fc2efc056a04116fe7c6708c3ded8c0c595631c9))
* **system:** add connection tracking and NetFlow ([e166efd](https://github.com/walnuss0815/vyos-client/commit/e166efd4d4936a9a22cac1e7cfd7ef22ec009ae6))
* **system:** add tasks, commit archive and login options ([7fe8acb](https://github.com/walnuss0815/vyos-client/commit/7fe8acb7a866c480664eef9ef00c620191f809a9))
* **system:** add the VPP dataplane ([5dba7e4](https://github.com/walnuss0815/vyos-client/commit/5dba7e4a9c43534db4c66dc7fb5a85d12dac9570))
* **system:** offer security keys for SSH users ([6fd8c7e](https://github.com/walnuss0815/vyos-client/commit/6fd8c7ec94e0fd00482ebd6e310b34c950f51db8))
* **tls:** keep the certificate across restarts ([4182a0f](https://github.com/walnuss0815/vyos-client/commit/4182a0f4c208bbbe0d516fe78e795eb3d7797cee))
* **ui:** add a QR code component ([65605e8](https://github.com/walnuss0815/vyos-client/commit/65605e85771be706881e0130c3cd02b93bd48e5c))
* **ui:** add a search for pages and entries ([3250a17](https://github.com/walnuss0815/vyos-client/commit/3250a172f4d62d08c0a48fd51a61dee88d3ef87f))
* **ui:** give both bars the same list ([f501afd](https://github.com/walnuss0815/vyos-client/commit/f501afdec20802fcb59d4d04c986066484e8d104))
* **ui:** give the Dashboard facts equal widths ([37ecc8a](https://github.com/walnuss0815/vyos-client/commit/37ecc8a14c57b68fab1116f79217337f2d97517b))
* **ui:** hide the image update check if it is off ([90c99f6](https://github.com/walnuss0815/vyos-client/commit/90c99f6bca5275d5a4fcf2336cc0d4926467d55b))
* **ui:** leave out what is switched off ([a2511f8](https://github.com/walnuss0815/vyos-client/commit/a2511f8d2456af4893aff608fd7311aaaa29669d))
* **ui:** link configuration warnings to their page ([0582e20](https://github.com/walnuss0815/vyos-client/commit/0582e20a2f6df46adaf3fdeb88a59572e17e2490))
* **ui:** link images to their containers ([98dd56c](https://github.com/walnuss0815/vyos-client/commit/98dd56c253342711e1027367ea1ee135997686d5))
* **ui:** move the bars below the page ([1104957](https://github.com/walnuss0815/vyos-client/commit/1104957cfaf7611bce1f0d2202d987739084652d))
* **ui:** remove duplicates from the Dashboard ([45532fd](https://github.com/walnuss0815/vyos-client/commit/45532fd4f16a846c8013cf48f72f502e59dd8c40))
* **ui:** show hardware and more live states ([c0dfcd7](https://github.com/walnuss0815/vyos-client/commit/c0dfcd7c4720cc49267a072e8b39ac8438c58a32))
* **ui:** show interface errors and container state ([7671c2c](https://github.com/walnuss0815/vyos-client/commit/7671c2cb63ea4a8458bda9d4cf6357bdc9fe0db7))
* **ui:** show more about interfaces ([3781d72](https://github.com/walnuss0815/vyos-client/commit/3781d724223732721578bf0b8202c6ca83d8efda))
* **ui:** show neighbors and DHCPv6 leases ([809a7d5](https://github.com/walnuss0815/vyos-client/commit/809a7d50f952d376de04ebd0bf22762aa131eea3))
* **ui:** show problems in a bar above every page ([eb90ad5](https://github.com/walnuss0815/vyos-client/commit/eb90ad58c1878aaacbc9ef77c55398a71e014d0f))
* **ui:** show the status of services and VyOS updates ([1953432](https://github.com/walnuss0815/vyos-client/commit/1953432b9fe58431bc8fc7178aca10ed33df2f8c))
* **ui:** show what needs attention on the Dashboard ([77341cc](https://github.com/walnuss0815/vyos-client/commit/77341cc46275b3ace8527e219396b1dafc4540e9))
* **ui:** sort the connections and processes ([0b8a553](https://github.com/walnuss0815/vyos-client/commit/0b8a5531756edacbe7dace7928a3b2a6b78921b5))
* **ui:** sort the processes by share too ([dfa9cb3](https://github.com/walnuss0815/vyos-client/commit/dfa9cb3783738738bc3da7634bb078ab727ff024))
* **vpn:** add DMVPN and the missing options ([ff6aa7b](https://github.com/walnuss0815/vyos-client/commit/ff6aa7b9e3bcc1438502a5fd362eb0e110787c9a))
* **vpn:** show tunnels and connected users ([f5eab6f](https://github.com/walnuss0815/vyos-client/commit/f5eab6fc9c14f3e770ac7506cdb64b0aeebbcc33))


### Bug Fixes

* **auth:** end a session in all tabs on sign-out ([fc17e33](https://github.com/walnuss0815/vyos-client/commit/fc17e33738714f90a9734615c7e8b2ecae2c3d85))
* **auth:** keep a new login after a sign-out ([5a3ad9a](https://github.com/walnuss0815/vyos-client/commit/5a3ad9a1522ee6bcf241a76ed3f37e6def97493e))
* **config:** let the documented setup sign in safely ([4932614](https://github.com/walnuss0815/vyos-client/commit/4932614df6fd34722cb2fa82c32feb801f52ffa8))
* **dashboard:** load the page before the charts ([9a70e40](https://github.com/walnuss0815/vyos-client/commit/9a70e409d34b91a393b84d979f3306adacdb1b6e))
* **docs:** make the bridge example work ([2a45b74](https://github.com/walnuss0815/vyos-client/commit/2a45b74379854273a59380115165d08f73d260f4))
* **firewall:** name options missing in 2026.11 ([518e231](https://github.com/walnuss0815/vyos-client/commit/518e231e065282f7b45df3fbe5c5ddf250d8944b))
* hide config copies and don't count early logins ([387d7e4](https://github.com/walnuss0815/vyos-client/commit/387d7e44661ff3c30f7619851f12dc3911d9995c))
* **interfaces:** keep keys and correct warnings ([44e224c](https://github.com/walnuss0815/vyos-client/commit/44e224c57378b4152249fd00c818e4ffbcdf84dd))
* **nat:** don't offer to count traffic where VyOS can't list it ([768c635](https://github.com/walnuss0815/vyos-client/commit/768c635607d06aae80982997b2829085a8a1be8e))
* **nat:** link to the counting of traffic ([5ea8554](https://github.com/walnuss0815/vyos-client/commit/5ea855423134603dc834eae06c812897ec98726e))
* **nat:** load the active translations only on request ([168f054](https://github.com/walnuss0815/vyos-client/commit/168f05423031a14f741d72b3600ae518e411be53))
* notice when VyOS has confirmed nothing ([4dcb130](https://github.com/walnuss0815/vyos-client/commit/4dcb130ca2c5dd0b1d76e1995ed90bcbf041998b))
* **service:** keep other scheduled tasks ([1055493](https://github.com/walnuss0815/vyos-client/commit/10554939ec0c9edd35b8ddb63dda6dd8a72dcfe0))
* **service:** mask the login of a parent proxy ([5d3c7f4](https://github.com/walnuss0815/vyos-client/commit/5d3c7f44a60adc6bd7efcaaf0685ada1821a4005))
* **system:** catch settings that stop VPP ([2c6ffbd](https://github.com/walnuss0815/vyos-client/commit/2c6ffbd2475ea26bc742ccf428658d99f21b29ce))
* **ui:** keep the clearer reason for a missing status ([8f33378](https://github.com/walnuss0815/vyos-client/commit/8f33378847f742f0f303473b94613c65a789eaed))
* **upgrades:** finish and save app updates ([2752fae](https://github.com/walnuss0815/vyos-client/commit/2752faed752bd486982f2849b6b7e55fdbe46797))
* warn when VyOS undoes a failed change ([018c4e6](https://github.com/walnuss0815/vyos-client/commit/018c4e6db8a82dc81e11af6d72e9dea330e5d1d7))


### Performance Improvements

* **ui:** look for problems after the page has loaded ([ccb33f8](https://github.com/walnuss0815/vyos-client/commit/ccb33f8bb12fb8ecc96c883cbd18ce0e84d7b2a1))


### Documentation

* update the Dashboard screenshot ([41a8138](https://github.com/walnuss0815/vyos-client/commit/41a8138274719a0300d39c27ab5c6ee24dea32aa))
* update the Dashboard screenshot ([1a05d73](https://github.com/walnuss0815/vyos-client/commit/1a05d735f92e2e67f2a867b05312d4b6fd3a35ea))
* update the Dashboard screenshot ([0dfb926](https://github.com/walnuss0815/vyos-client/commit/0dfb926ae0fc1fe17cf4a870e2f5008a6af4e0d7))

## [2.9.1](https://github.com/walnuss0815/vyos-client/compare/v2.9.0...v2.9.1) (2026-12-28)


### Bug Fixes

* **config:** mask two more secrets ([dcd29a9](https://github.com/walnuss0815/vyos-client/commit/dcd29a9c826a3e4f45eb557d84dde7422d0bfaf7))
* **logs:** mask secrets that VyOS logs ([516c3e5](https://github.com/walnuss0815/vyos-client/commit/516c3e50949900a7152770c76f912c6263df0d97))
* **vpn:** remove a RADIUS option that VyOS rejects ([75163fd](https://github.com/walnuss0815/vyos-client/commit/75163fd1ec642f975b865a73effb431f70e0f75b))

## [2.9.0](https://github.com/walnuss0815/vyos-client/compare/v2.8.0...v2.9.0) (2026-12-27)


### Features

* **ui:** add a storage chart to the Dashboard ([1693579](https://github.com/walnuss0815/vyos-client/commit/16935790c92ab4f7de366f050c83971a8949d750))
* **ui:** add grouped menu, logo and new login page ([b539144](https://github.com/walnuss0815/vyos-client/commit/b539144065cfa3c5f73e1b5bce2621db84bee04c))
* **ui:** add Mantine and load pages on demand ([4835985](https://github.com/walnuss0815/vyos-client/commit/4835985be901513d368c8cac569c6e0e6fbae3b6))
* **ui:** add shared page parts ([d29029e](https://github.com/walnuss0815/vyos-client/commit/d29029e3f7054ba958888a7f6b92f1d6e374e798))
* **ui:** add shared parts for lists and settings ([aa745e7](https://github.com/walnuss0815/vyos-client/commit/aa745e79d3ac3d5b3ce677b9a0fe5f7efc1c51a0))
* **ui:** ask before unqueued input is lost ([8460bc4](https://github.com/walnuss0815/vyos-client/commit/8460bc445a2dcb8c05ea8c494f146a3f7a2b9cb3))
* **ui:** convert Config Tree, Logs and Files ([a9d48ad](https://github.com/walnuss0815/vyos-client/commit/a9d48ad240f8a5e8e502b3918e08e6a67212bdda))
* **ui:** convert High Availability and Policy ([a98429b](https://github.com/walnuss0815/vyos-client/commit/a98429b1520cc81d2ff959347d89eb89c446301b))
* **ui:** convert Load Balancing and QoS ([8b42b67](https://github.com/walnuss0815/vyos-client/commit/8b42b6716d7ca2a9a34c90ce6ff4ecdf83803a19))
* **ui:** convert the Firewall pages ([63fcf92](https://github.com/walnuss0815/vyos-client/commit/63fcf92cb8c7235294a35536f083e5c36121212e))
* **ui:** convert the Interfaces pages ([f543694](https://github.com/walnuss0815/vyos-client/commit/f5436942928fa9d12034783e8652456a9f6321ba))
* **ui:** convert the NAT pages ([393a3ac](https://github.com/walnuss0815/vyos-client/commit/393a3ac5970c38ac0a4228d86b52e620685bc530))
* **ui:** convert the PKI and Container pages ([be4aa60](https://github.com/walnuss0815/vyos-client/commit/be4aa6003158708d0fc5576ecdd1c649773f05ed))
* **ui:** convert the Protocols pages ([6e19dc3](https://github.com/walnuss0815/vyos-client/commit/6e19dc3ffc9d5e9b252d9f11b72a930c71951ca8))
* **ui:** convert the service pages ([0a93654](https://github.com/walnuss0815/vyos-client/commit/0a936540be6ba5ef1b24380c9457aadfab3970e1))
* **ui:** convert the System pages ([d76d385](https://github.com/walnuss0815/vyos-client/commit/d76d38596b21dcb25f6e1af672a1ab1ba58de58e))
* **ui:** convert the VPN pages ([6206029](https://github.com/walnuss0815/vyos-client/commit/6206029c7d89bc6a879852a8b3e02790bba2e822))
* **ui:** finish the overhaul ([a82a22c](https://github.com/walnuss0815/vyos-client/commit/a82a22ccbd0c3ccda3d0c7a955d0db80023a867a))
* **ui:** keep the configuration warnings in view ([1f653c9](https://github.com/walnuss0815/vyos-client/commit/1f653c998da97f387e8d17e4982c3d230c6663c2))
* **ui:** list all services and move DHCP there ([c83f240](https://github.com/walnuss0815/vyos-client/commit/c83f2405c4df2322ddb52776f149ed4b1afd6e49))
* **ui:** make the Dashboard compact ([062f578](https://github.com/walnuss0815/vyos-client/commit/062f578683249d571c81632621364fdf8cc1b76a))
* **ui:** show amounts in the memory and storage charts ([f3d6e06](https://github.com/walnuss0815/vyos-client/commit/f3d6e062aa3e0bd1a116f8ae805980d4b002e676))
* **ui:** show queued changes in lists and in words ([339c67a](https://github.com/walnuss0815/vyos-client/commit/339c67a0b8efaf0a0b74fdc3895b47f83d4ce9b3))
* **webapp:** compress and cache the frontend ([b1ada72](https://github.com/walnuss0815/vyos-client/commit/b1ada722d8ea6a8b84c6be36eb71f1f8a28eac08))


### Bug Fixes

* **api:** raise the commit limit to 50 ([9faa34e](https://github.com/walnuss0815/vyos-client/commit/9faa34e10487978c83254928b681ba579bc38abe))
* **e2e:** make single local specs run as documented ([35b522f](https://github.com/walnuss0815/vyos-client/commit/35b522f5e88c115f0da6e16e9479a334c9b07d0c))
* **firewall:** use the current zone member path ([f50834f](https://github.com/walnuss0815/vyos-client/commit/f50834f73285cdb87535649a9b4150b27344d2e3))
* **mask:** mask three more secret leaves ([90ec4c5](https://github.com/walnuss0815/vyos-client/commit/90ec4c54fd3bb5f51a4b6691889251d28a63373e))
* **renovate:** propose VyOS image updates ([7dc4605](https://github.com/walnuss0815/vyos-client/commit/7dc46052c10e9ebeef39303955d6f81ae51fc0db))
* **ui:** keep the menu in place while scrolling ([2288a77](https://github.com/walnuss0815/vyos-client/commit/2288a776f9fc419f5d23e9a23aa5dbbd962d24f5))
* **ui:** mark files that can not be opened ([b6756b5](https://github.com/walnuss0815/vyos-client/commit/b6756b5a90ea18c65d5c349a6ba53c948866509f))
* **ui:** open Files from the menu again ([acdaba8](https://github.com/walnuss0815/vyos-client/commit/acdaba86e6b269b42e332be4a20ea2e8f0557119))
* **ui:** restore button colors and contrast ([b0339a1](https://github.com/walnuss0815/vyos-client/commit/b0339a16a122e9d15df3135e164e0f215b56af0f))
* **ui:** say what an unconfirmed Safe apply does ([a359134](https://github.com/walnuss0815/vyos-client/commit/a359134b3fb148a742864fd4ec1afcef06cc4c6f))
* **ui:** separate load errors from empty pages ([f4e2709](https://github.com/walnuss0815/vyos-client/commit/f4e2709e28f02c481a8ae83ca0556b24d461067a))
* work with all supported VyOS Stream releases ([dd4c084](https://github.com/walnuss0815/vyos-client/commit/dd4c08405122d54dc05fc9075a0fb46748321e45))


### Documentation

* describe the release PR flow ([3a379b4](https://github.com/walnuss0815/vyos-client/commit/3a379b4661984ae3d1426aa7db9fa21458210d20))
* **renovate:** clarify VyOS pin updates ([7d49302](https://github.com/walnuss0815/vyos-client/commit/7d49302311a4b0fc280207d9d47d4884d2a86ba3))
* update the Dashboard screenshot ([28ad1d9](https://github.com/walnuss0815/vyos-client/commit/28ad1d907c108f0a37ec2415a403f6ffd539695e))
* update the Dashboard screenshot ([edf3b19](https://github.com/walnuss0815/vyos-client/commit/edf3b1941748a8b81a724c34549872648c48e7fe))
* update the Dashboard screenshot ([7b32574](https://github.com/walnuss0815/vyos-client/commit/7b32574ea89a91c27106f50d73f2caaf175a6032))
