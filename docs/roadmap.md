# Roadmap

## Goal

Everything someone manages day to day has a page of its own. The Config
Tree stays for the rest: it can edit the whole configuration, including
what is new in VyOS.

## What has a page

The areas are named as in the menu. "Only in the Config Tree" lists what
VyOS can do but the pages can't. A page keeps such options when it changes
an entry.

| Area | Pages | Only in the Config Tree |
|---|---|---|
| Interfaces | Live State, Neighbors, Ethernet, Bonding, Bridge, WireGuard, PPPoE, VRFs, with VLANs; under More: tunnels, VTI, dummy, loopback | VXLAN, GENEVE, wireless and WWAN; 802.1X, ethtool settings, ARP and other IP options of Ethernet, bonds and bridges, routing options of a VRF |
| Protocols | Live Routes, Static Routes, BGP, OSPF, OSPFv3 | RIP, IS-IS, BFD profiles, multicast, MPLS, RPKI and other protocols; BGP: route maps and prefix lists of a neighbor, address families besides IPv4 and IPv6 unicast, most global parameters; OSPF: virtual links, route maps, summaries, timers |
| Load Balancing | WAN, HAProxy | - |
| QoS | Policies, Interfaces, Match Groups | the policy types `drop-tail`, `fair-queue`, `random-detect` and `network-emulator`; shaping of incoming traffic |
| High Availability | VRRP, Conntrack-sync | `virtual-server` |
| Firewall | Zones, Rulesets, Groups, Global Options | geoip, dynamic groups (their members are shown) and remote groups, bridge rulesets, the `raw` chains, flowtables |
| NAT | Source, Destination, Static | NAT64, NAT66, CGNAT, options of the translation |
| VPN | IPsec Crypto Groups, IPsec Site-to-Site, IPsec Remote Access, IPsec Settings, L2TP, PPTP, SSTP, OpenConnect, state of WireGuard | DMVPN profiles, OpenVPN, certificates and groups for IPsec with L2TP, identity-based configuration of OpenConnect |
| Policy | Prefix Lists, Lists, Route Maps, Local Route, Policy Routes | access lists, GeoIP matches of policy routes, less common matches and changes of route maps |
| PKI | Certificate Authorities, Certificates (also with ACME), Key Material, Defaults | OpenSSH and OpenVPN keys |
| Service | DHCP server (also with client classes, updates of a DNS server and high availability), relay and leases, DHCPv6 server, relay and leases, router advertisements, NDP proxy, DNS forwarding with own records, Dynamic DNS, mDNS repeater, HTTPS API, SSH, console server, LLDP, SNMP, monitoring (Prometheus, Zabbix, network events), NTP, TFTP server, broadcast relay, event handler | webproxy, config-sync, IPoE and PPPoE server, Suricata, Telegraf, the blackbox exporter, SLA, stunnel, AWS gateway load balancer |
| Container | Containers, Networks, Registries, Images | - |
| System | General, Hardware, Users (also with one-time codes), Syslog, History, Backup, Power, Images, Upgrades; under More: scheduled tasks, commit archive, login options, RADIUS and TACACS+, system options | conntrack, IP and IPv6 options, flow accounting, sFlow |
| Diagnostics | Ping, Traceroute, Connections, Processes | - |
| Logs, Files | logs of the router and its containers, `/config` and `/var/log` (read-only) | - |

## Next

Not decided. Candidates are the services in the table above, PPPoE
interfaces, and route maps and prefix lists for BGP neighbors.

## Out of scope for now

- Different rights for different users. Everyone who can sign in has full
  access, also VyOS users with an `operator` group.
- Sign-in for RADIUS and TACACS+ users: they have no password on the router
  to check against, see [security.md](security.md#why-not-vyos-login-credentials).
- Asking for the one-time code of a VyOS user when signing in to this app.
- A record of who changed what. All changes reach VyOS with the same API key.
- Generating certificates. The app stores certificates and keys that exist
  already, or has VyOS request them with ACME.
- DNS lookups: the REST API can't run them, see
  [architecture.md](architecture.md#why-rest-only-no-ssh-no-graphql).
- arm64 images: VyOS only runs on amd64.
