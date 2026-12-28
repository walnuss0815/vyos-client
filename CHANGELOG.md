# Changelog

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
